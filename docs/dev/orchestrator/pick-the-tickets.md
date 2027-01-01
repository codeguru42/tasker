---
name: pick-the-tickets
description: Load this document when you select tickets for the orchestrator.
---

# Pick the tickets

The reader of this page is the orchestrator.

## Pick the tickets

The orchestrator does all the steps of this section.

- Take tickets only from the Todo column of the project board, and only from the scope of the orchestrator. The scope is
  a milestone scope or a set scope, as [The scope](../../orchestrator.md#the-scope) says. An issue of the scope is an
  issue of the milestone of a milestone scope, or an issue of the set of a set scope.
  - For a milestone scope, take tickets only from the milestone of the scope. Do not start a ticket from a later
    milestone. A new issue can join the milestone during the run. The orchestrator picks it at its next read of the
    board, and it asks the user nothing about it. The fill rule of the bullet "Run at most `maxTaskSubagents` task
    subagents at the same time" covers each pick.
  - For a set scope, start only an issue of the set whose card is in Todo. The milestone of the issue does not stop its
    start. An issue with no milestone can also start. Start no issue outside the set, also an issue in the same
    milestone as an issue of the set. The sentence "Do not start a ticket from a later milestone" does not cover a set
    scope.
  - An issue joins a set only by a word of the user. A word of the user that adds an issue also starts a read of the
    board. No message of another session adds an issue to the set.
  - The reason of the set scope: the user can run a few chosen issues, and they need no milestone of their own.
  - A held issue is an issue of the set that the orchestrator keeps in its list of held issues in the session. An issue
    joins the list at the read that sees a change of its milestone compared with the read before. The first read of the
    session has no read before, so it puts no issue in the list. The issue stays in the list until the user answers for
    it. The list is the test of a held issue. No milestone also counts as a milestone here. This page gives no order of
    the milestones in a set, so each change counts. When an issue becomes a held issue, and at each further change of
    its milestone, the orchestrator of the set tells the user and asks the user what it must do. For a move to a
    milestone, it also tells the orchestrator of the new milestone with a message, if the session list of the tools has
    `orchestrator-<slug>` with the slug of that milestone. For a move to no milestone, no such orchestrator exists, so
    it sends no message. A held issue starts no task and no task subagent, and its parked task does not come back. This
    holds for a held issue with a parked task, with a task in progress and with no task. The hold lasts until the answer
    of the user. A word of the user is the answer, and the orchestrator does what the user says. For a set scope, the
    orchestrator then reads the board, as [The event reads of a set scope](#the-event-reads-of-a-set-scope) says. This
    page names no fixed set of answers. After the answer, the orchestrator does not treat the issue as held again unless
    its milestone changes once more. No issue leaves the set by itself, and the move adds no hold label. How the
    orchestrator sees the move is open. The way that this page names is the compare of the milestone in the set read of
    [the board-read bullet](#pick-the-tickets) with the milestone of the read before. A new orchestrator session does
    not see a move from before its first read. If the read, the session list or the message fails,
    [the failure rule](../shared/limits.md#the-failure-rule) applies. Case: #B of the set moves from M32 to "Future". At
    the next read of the board, the orchestrator of the set tells the user. If `orchestrator-future` runs, it also tells
    that session. Before the user answers, a second move of #B gives a second notice, and the orchestrator of the new
    milestone gets a message. Case: #B of the set has no task, and its card is in Todo. The user moves #B from M32 to
    M30. At the next read of the board, the orchestrator tells the user and does not start #B until the user answers.
- The earlier-blocker offer: for a milestone scope, a ticket of the milestone can wait on an open blocker of an earlier
  milestone that no orchestrator runs. An earlier milestone is a numbered milestone with a lower number, for example M19
  before M20. The number is the number in the title of the milestone, for example 19 in "M19 — Polish". A blocker of
  "Docs", of "Future" or of no milestone is not of an earlier milestone. Then the orchestrator tells the user and offers
  to run those blockers, as [A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user) says.
  The orchestrator runs them only on the word of the user. The blockers keep their milestone. For such a blocker, the
  word of the user wins over the words "only from the milestone of the scope" of the first bullet of this section. The
  sentence "Do not start a ticket from a later milestone" does not cover such a blocker, because the blocker is of an
  earlier milestone. Each other bullet of this section still applies to the start of such a blocker, for example
  [the stacking rule](#the-stacking-rule) and the limit of the bullet "Run at most `maxTaskSubagents` task subagents at
  the same time". If the user says no, the orchestrator makes no new offer for that ticket and those blockers. The user
  can still ask the orchestrator to run them at any time. No orchestrator runs a blocker when two facts are true. First,
  the output of `tasker task status` lists no task for the full issue key of the blocker. Second, the session list of
  the tools, for example `ListAgents`, has no session `orchestrator-<slug>`, with the slug of the milestone of the
  blocker as [The slug](../../orchestrator.md#the-slug) gives it.
  [The notice rule](../shared/doc-reads.md#the-notice-rule) gives the form of the name.
  `gh issue view <blocker> --json milestone -q '.milestone.title'` gives the milestone of the blocker. A missing match
  is an answer and not a failure: no task for the key means "no task", and no such session means "no session". If
  `tasker task status` fails, [the failure rule](../shared/limits.md#the-failure-rule) applies, and the orchestrator
  makes no offer at that moment. If the session list fails, the failure rule applies, and the orchestrator makes no
  offer at that moment. If the read of the milestone fails, the failure rule applies, and the orchestrator makes no
  offer at that moment. After a failure, the orchestrator does the check again at its next read of the board. On
  2026-10-18, tickets of M20 waited on tickets of M19 that no orchestrator ran. The user then told orchestrator-m20: "Go
  ahead and work on the issues from M19 that block M20 issues."
- The outside-blocker offer: in a set scope, an issue of the set can wait for an open blocker outside the set that is
  not ready to stack. The set read of the board-read bullet gives the open blockers. The orchestrator does these steps
  for each such blocker:
  1. Start a subagent. The subagent reads the Requirements section and the Docs section of both issues. It decides
     whether the blocker is a logic blocker or a file-overlap blocker, and it reports the kind and the reason.
  2. A logic blocker is a blocker that the issue needs for a reason of code or docs. A file-overlap blocker is a blocker
     with a same-file link, as [A ticket on hold](#a-ticket-on-hold) defines it. If the subagent cannot tell the kind,
     the blocker is a logic blocker, the same way as that section judges a link.
  3. For a logic blocker, offer the user to run the blocker, as
     [A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user) says. With a yes of the user,
     the blocker joins the set.
  4. For a file-overlap blocker, offer the user two choices: run the blocker, or remove the blocked-by link. With a yes
     for the run, the blocker joins the set.
  5. With a yes for the removal, do steps 3 to 5 of the link removal of a hold in [A ticket on hold](#a-ticket-on-hold)
     for that one link. The issue of the set is the blocked issue of those steps. The yes of the user is the approval of
     the write. No removal happens without that yes.

  The orchestrator makes one offer for each blocker. If the user says no, it makes no new offer for that blocker. The
  user can still ask at any time. If the subagent fails or gives no kind,
  [the failure rule](../shared/limits.md#the-failure-rule) applies. The orchestrator makes no offer at that moment, and
  the issue waits. It starts the subagent again at its next read of the board.

  This page gives no test of "no orchestrator runs" for a blocker of a set scope. It also gives no order of the
  milestones in a set. Both points are open.

  Case 1: a set of #A and #B. #A waits for an open #E outside the set that is not ready to stack. #A needs a function
  that #E adds. The subagent reports a logic blocker, and the orchestrator offers to run #E.

  Case 2: the same set. #A and #E edit one place of one doc, and the link is a same-file link. The subagent reports a
  file-overlap blocker, and the orchestrator offers to run #E or to remove the link.

- Start a ticket only as [the stacking rule](#the-stacking-rule) says. No orchestrator that knows of an open broken-test
  issue starts a ticket, except that issue itself (see the broken-test rule in
  [A failed CI run](../task-subagent/ci-wait.md#a-failed-ci-run)).
- The set-scope status read: an orchestrator of a milestone scope owns each task of an issue of its milestone. An
  orchestrator of a set scope owns each task of an issue of its set. A parked task of an issue of the scope is a task of
  the scope, so the orchestrator owns it. A task of an issue of the scope that another session started is also a task of
  the scope, and the orchestrator owns it too.
  - The check is only for an orchestrator of a set scope. Before each start, it runs
    `tasker task status --issue <issue key>`. The read shows which task of the issue is in flight. The orchestrator of a
    milestone scope does no such read.
  - If no task of the issue is in flight, the ticket can start by the other rules of this section. A held issue does not
    start until the user answers, as [the move paragraph](#pick-the-tickets) of the first bullet says.
  - If a task of the issue is in flight, the orchestrator starts no second task. The card of the issue gives the case:
    - The Todo case: the task is a parked task of the set. If the issue is not a held issue, the orchestrator starts a
      task subagent for it by the comeback of [the defer rule](#the-defer-rule), unless an answer of the user for that
      issue says otherwise. For a held issue, the orchestrator follows [the move paragraph](#pick-the-tickets).
    - The In progress case: if no task subagent of this orchestrator drives the task, the task is in flight under
      another session. The issue sits in two scopes, for example in the set and in a milestone that another orchestrator
      runs. The orchestrator tells the user and asks the user for a decision, as
      [A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user) says. The ticket does not
      start until the user decides. The exception holds only at the start of a new orchestrator, before its first pick.
      For an entry of [the task list](handoff-orchestrator.md#the-task-list) in the handoff file of its first message,
      the new orchestrator starts the task subagent of that entry and asks the user nothing, as
      [The start of the new orchestrator](handoff-orchestrator.md#the-start-of-the-new-orchestrator) says. At each later
      read, this case holds as written, also for an issue of such an entry.

  The ownership rule covers a task that sits in one scope. The check covers an issue that sits in two scopes.

  The check has a limit. Two orchestrators that read at the same moment can both start. Then `tasker task start` prints
  `task already started` (`src/commands/start.ts`), and two task subagents drive one task. If `tasker task status`
  fails, [the failure rule](../shared/limits.md#the-failure-rule) applies, and the ticket does not start at that moment.

  Case 1: a set of #A and #B. #A is also in M31, and `orchestrator-m31` runs a task of #A with its card in In progress.
  The orchestrator of the set reads `tasker task status --issue` for #A, finds the task, does not start #A and asks the
  user for a decision.

  Case 2: the same set. #B is not a held issue. #B has a parked task, and its card is in Todo. The parked task is a task
  of the set. The orchestrator of the set starts a task subagent for it by the comeback rule.

  Case 3: the same set. The user defers #B to "Future" while its task is in flight. The defer rule moves the card to
  Todo. At the next read of the board, the orchestrator of the set sees the move. It tells the user and starts no task
  subagent for #B until the user decides. The orchestrator tells the user one time. The next reads of the board do not
  restart the task before the user decides, because #B stays a held issue until the user answers, as
  [the move paragraph](#pick-the-tickets) says.

- A manual-steps issue is an issue whose body says that no assistant session runs it.
  [What goes in a ticket](../planner.md#what-goes-in-a-ticket) gives its form. The orchestrator starts no task for it
  and runs no `tasker task show` for it. Each ticket that it blocks waits until it closes. While it is open, its
  milestone is not done. The earlier-blocker offer does not cover such an issue.

  For an open issue of this kind, the orchestrator of its milestone asks the user in its question pane, as
  [Start](../question-pane/question-pane.md#start) says. If an open question of the orchestrator already asks for these
  steps, the orchestrator asks nothing. The question asks the user to do the steps, to close the issue and then to
  answer the question. After the answer, the orchestrator reads the board. If the issue is still open, the orchestrator
  tells the user that its tickets wait. If the read fails, [the failure rule](../shared/limits.md#the-failure-rule)
  applies.

- The priority rule: among the tickets that can start, the orchestrator starts a ticket with the priority `P0` first.
  Then it starts a ticket with `P1`, then a ticket with no priority, then a ticket with `P2`. The priority of a ticket
  is the value of the field `Priority` on its card, as [The project board](../shared/issues.md#the-project-board) says.
  The rule covers the tickets of the scope.

  Within one repo, the orchestrator uses blocker preference within the group with `P1`, the group with no priority, and
  the group with `P2`. Within each group, a ticket with a qualifying link comes before a ticket with no qualifying link.
  A qualifying link shows that the ticket blocks at least one other open issue in the scope. The ticket and the blocked
  issue must both belong to the scope, as [The scope](../../orchestrator.md#the-scope) defines it. Use the open issue
  list and blocked-by links from the same board read described in the next bullet. A link counts when the blocked issue
  is in that open issue list and the link names this ticket's repo and issue number. Under
  [A ticket on hold](#a-ticket-on-hold), an issue with the label `on hold` does not count as a blocked issue for this
  test. One link is enough, regardless of other blockers or the number of qualifying links. Count open issues outside
  Todo when they meet the same test. If both tickets block another open issue in the scope, or neither does, the lower
  issue number comes first. This is the tie breaker, and it also applies to tickets with no priority. The request put
  all eligible `P0` tickets first in their existing order, so blocker preference does not apply to `P0`. Among `P0`
  tickets in one repo, the lower issue number comes first regardless of which ticket blocks others. On 2026-11-25, the
  user said: “Preferring tickets that block others is fine”. Work that other tickets need lands earlier, so more tickets
  can start sooner. This preference adds no issue or board read. For a milestone scope, use the links from the last
  board read that supplied them, with the open issue list from that same read. An added or removed link affects the
  preference at the next read that supplies links. For a set scope, use the blocked-by links from the current board
  read. Apply the full priority rule again at each existing board read.

  These rules order tickets in one repo. They apply to both a milestone scope and a set scope. In a set scope, an
  issue's milestone does not change its place in the order. The tie breaker uses issue number, not creation date.

  The tie breaker adds no read of an issue and no read of the board. The reads of the board that this section already
  does give the number of each ticket. This page gives no order of two tickets of different repos. The reason for the
  tie breaker: the board reads already give each ticket's number, so issue numbers give a known order to tickets that
  remain tied after the blocker preference. An older issue most often holds the older decision, and a later issue builds
  on it. In this repo, GitHub gives the issues their numbers in the order of creation, so the lower number is the older
  issue.

  For a milestone scope, read the priorities with
  `gh project item-list 3 --owner codeguru42 --limit 1000 --format json --jq '.items[] | select(.content.type == "Issue" and .milestone.title == "<milestone>" and .priority != null) | "\(.content.number) \(.priority)"'`.
  Each line of the output gives the number of an issue and its priority, for example `587 P0`. A ticket with no line has
  no priority. For a set scope, read the priority of each issue of the set with the read of one issue in
  [The project board](../shared/issues.md#the-project-board). If a read fails,
  [the failure rule](../shared/limits.md#the-failure-rule) applies, and the orchestrator starts no ticket until the read
  works.

  The list order of [Start](../question-pane/question-pane.md#start) also uses the lower issue number after the
  priority.

  The rule changes no other rule of this section. The tie breaker is a part of the priority rule, so each rule that wins
  over the priority rule also wins over the tie breaker. A ticket with a priority still waits as
  [the stacking rule](#the-stacking-rule) says. It also still waits for the shared-file bullet and the move rule. A rule
  that orders or stops a start still wins. Examples are the pi gate, the bullet of a live security gap,
  [A ticket on hold](#a-ticket-on-hold) and the other gates of the fill rule.

  Other examples are the ban of [A failed CI run](../task-subagent/ci-wait.md#a-failed-ci-run), and the ban on a new
  ticket after the suggestion of a handoff in [The landing count](handoff-orchestrator.md#the-landing-count). Step 1 of
  [The steps of the old orchestrator](handoff-orchestrator.md#the-steps-of-the-old-orchestrator) and a hold of the user
  also win. So does a held issue of a set scope, as [the move paragraph](#pick-the-tickets) says. A kept slot of
  [the parent-hold rule](#the-parent-hold-rule) goes to its planned stacked ticket, whatever its number.

  A ticket that such a rule holds back takes no slot, and the next ticket in the order starts. At a later read of the
  board, the ticket takes its place under the full priority rule again. The one exception is an open question of
  [the open-question rule](#the-open-question-rule). Such a ticket keeps its place in the order, and the next ticket
  takes the free slot while the answer waits.

  The ticket of a parked task can come back to Todo in the scope (see [the defer rule](#the-defer-rule)). Such a ticket
  takes its place under the full priority rule. Each time the orchestrator reads the board, it applies the rule again.

- Each time a ticket lands, read the board again. Use the open issues of the scope and the issues that block them. For a
  milestone scope, read the open issues and blocked-by links with
  `gh issue list --milestone "<milestone>" --state open --limit 1000 --json number,blockedBy`. This supplies the open
  issue list and links for this board read and [the outside-Todo find](#pick-the-tickets). For a set scope, run one read
  for each issue of the set: `gh issue view <number> -R <repo> --json state,projectItems,milestone,blockedBy`. Take the
  state from `.state`, the column from `.projectItems[].status.name`, and the milestone from `.milestone.title`. Take
  the open blockers from the nodes of `.blockedBy.nodes` with the state `OPEN`. The milestone is empty for an issue with
  no milestone. A new issue can join a milestone while a run is in progress. An open issue can also lose its last open
  blocker while no ticket lands. If the orchestrator reads the board only at the start, such an issue can stay in Todo
  for hours. Slots can then stay free. The bullet "When the final report of the task subagent of a ticket says that the
  ticket landed" of [Land the work](land-the-work.md#land-the-work) gives the place of this read among the landing
  steps. After this read at a landing, the orchestrator runs [the outside-Todo find](#pick-the-tickets). The
  orchestrator also reads the board when a message of another session names one of these changes. For a milestone scope,
  the changes are a new issue in the milestone of the orchestrator, an added or a removed blocked-by link of an open
  issue of that milestone, or a move of an issue into that milestone. For a set scope, the one change is an added or a
  removed blocked-by link of an open issue of the set. A message about a new issue in the milestone of an issue of the
  set starts no read. A message of another session never adds an issue to the set. No peer sends such a message, as
  [The kinds of peer message](../../orchestrator.md#the-kinds-of-peer-message) says. If a read of the board fails,
  [the failure rule](../shared/limits.md#the-failure-rule) applies. The orchestrator starts no ticket that the read
  covers until a later read works. A failed milestone link read is a failed board read. This covers a message of each
  session on purpose. An orchestrator of a milestone scope also reads the board with its board watch job while no ticket
  of its scope waits for a slot, as [the board watch rule](../../orchestrator.md#the-board-watch-job) says. An
  orchestrator of a set scope has no such job. It reads the board at the
  [event reads of a set scope](#the-event-reads-of-a-set-scope). Each read of the board that does not come at a landing
  is a read of the board, but it is not a landing. It counts for each rule of this page that acts "at its next read of
  the board" or "each time it reads the board". So the full priority rule applies to each start after such a read. It
  does not count for a read that a rule ties to a landing, for example the read of the parent issue in
  [the parent-hold rule](#the-parent-hold-rule). Each rule that stops a start still wins, for example the ban of
  [A failed CI run](../task-subagent/ci-wait.md#a-failed-ci-run) and a hold of the user.

  The orchestrator also reads the board after a defer and after the end of a hold of
  [the parent-hold rule](#the-parent-hold-rule). It also reads the board after a stop of a task subagent whose slot it
  frees. It also reads the board after the end of a write subagent that got a link-removal request, as
  [The read of the board after a removal](../question-pane/question-pane.md#the-read-of-the-board-after-a-removal) says.
  An orchestrator of a set scope also reads the board after the end of a write subagent that does another step of one of
  [the events of a set scope](#the-event-reads-of-a-set-scope), as
  [the same section](../question-pane/question-pane.md#the-read-of-the-board-after-a-removal) says. At each of these
  reads and after the read at a landing, the fill rule applies the full priority rule. The bullet "Run at most
  `maxTaskSubagents` task subagents at the same time" gives it.

- The outside-Todo find: no issue of the scope waits out of sight of the user. The pick cannot start an issue that is
  outside Todo. So the orchestrator lists each such issue and raises it one time.

  An issue outside Todo is an open issue of the scope with at least one of these facts:
  1. It has a card in a column other than Todo, and `tasker task status` lists no task for its issue key.
  2. It has the label `on hold`, as [A ticket on hold](#a-ticket-on-hold) defines it.
  3. It has an open blocker outside the scope.
  4. It has no card on the project board.

  The term also covers an issue with its card in Todo and the label or such a blocker. For this term, no card is also a
  column of the issue. The facts of an issue are the column of its card, the label `on hold` and its list of open
  blockers outside the scope.

  The orchestrator runs the find at each start of its session, after the start reads and before the pick of the first
  ticket. It also runs the find after the read of the board at each landing. Each other read of the board runs no find,
  except the next read of the board after a failed find. For a milestone scope, an example of such another read is the
  read of the board watch job. The find reads each open issue of the scope. While an orchestrator of a milestone scope
  has the board watch job, the job reads the board two times each hour. The cost: an issue that leaves Todo between two
  landings gets its raise at the next landing.

  The find only reads, raises and updates the record. It starts no ticket and stops no start. It uses a fact that a read
  of the board at that moment already gave, also the `on hold` read of [A ticket on hold](#a-ticket-on-hold). If no such
  read gave the fact, for example at the start, the find reads it. For a milestone scope, it reads the column of each
  card and the labels of the open issues of the milestone with
  `gh issue list --milestone "<milestone>" --state open --limit 1000 --json number,labels,projectItems --jq '.[] | "\(.number)|\([.projectItems[].status.name] | join(","))|\([.labels[].name] | join(","))"'`.
  Each line of the output gives the number of an issue, the columns of its cards separated by commas, and its labels
  separated by commas. A `|` separates the three parts. It reads `tasker task status` for the tasks in flight.

  An empty second part shows an issue with no card.

  For a milestone scope, the read of the open blockers is a read of the find:
  `gh issue list --milestone "<milestone>" --state open --limit 1000 --json number,blockedBy`. Each node of
  `.blockedBy.nodes` has a state, and a closed blocker can also show in the nodes. So the find keeps only the nodes with
  the state `OPEN`.

  For a milestone scope, an open blocker is outside the scope when its number is not in the list of the open issues of
  the milestone. The find reads no milestone of a blocker for this test. For the open blockers of one issue, the find
  uses the read of the paragraph "If the new milestone is" of step 7 of [the defer rule](#the-defer-rule). If a raise
  names the milestone of a blocker, the find uses the read of [the earlier-blocker offer](#pick-the-tickets).

  For a set scope, an issue of the scope is an issue of the set, as the first bullet of this section says. The reason:
  no issue of a set waits out of sight of the user. The find covers each open issue of the set. A closed issue of the
  set drops out of the find, and the find raises nothing for it. The find runs at the same times as for a milestone
  scope. Each other rule of the find holds in the same way, for example the failure rule, the table and the record.

  For a set scope, the find takes the state, the column and the open blockers of each issue from the set read. The set
  read is the one of [the board-read bullet](#pick-the-tickets). If a read of the board at that moment already gave a
  fact, the find uses that fact.

  The find takes the label `on hold` from the read of [A ticket on hold](#a-ticket-on-hold). An issue of the set has the
  label when its number is in the output of that read. For fact 1, the task in flight comes from
  [the set-scope status read](#pick-the-tickets), `tasker task status --issue <issue key>`. A task of the set that
  another session started counts as a task in flight, because it is a task of the scope.

  For a set scope, an open blocker is outside the scope when the set does not name it. The milestone of the blocker does
  not decide this, so the find reads no milestone of a blocker. Such a blocker is fact 3 only when it is not ready to
  stack, as [the outside-blocker offer](#pick-the-tickets) says. So the find raises nothing for an issue that the pick
  can start by [the stacking rule](#the-stacking-rule). The find also raises nothing for a held issue of the set, as the
  move paragraph of the first bullet defines it. The reason: the move paragraph already tells the user, and a held issue
  starts no task.

  For an issue with more than one fact, the first row of this table that holds gives the raise:

  | Fact of the issue                                       | Raise      | Choices of the question            |
  | ------------------------------------------------------- | ---------- | ---------------------------------- |
  | It has a card in another column, with no task in flight | A question | Move the card to Todo, or leave it |
  | It has the label `on hold`                              | A report   |                                    |
  | It has an open blocker outside the scope                | A report   |                                    |
  | It has no card on the project board                     | A report   |                                    |

  Each raise names the issue, its facts and why the pick does not start it. A report needs no answer and starts no wait.
  One report covers each issue of one find that gets a report. The orchestrator shows it as text in its own tab. The
  reasons of the table: the orchestrator can act on a decision about a card in a wrong column. A hold comes from a word
  of the user, and only a word of the user ends it. A blocker outside the scope needs work outside the scope.

  The reason of the last row: the docs give no command that adds a card to the board. A workflow of the board adds each
  new issue, so the orchestrator has no move to offer.

  Before the question, an agent evaluates the issues of the question. It gives a recommendation for each issue, or it
  names groups of issues that share a trait. The orchestrator adds these results to one question that names all issues
  of the find. It asks the question in its own question pane, in the form of
  [A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user). The choices of the question are
  these: accept the recommendations, give the decisions of the user, or split the question into smaller batches as
  follow-up questions.

  For each issue with the decision "move", the orchestrator moves the card to Todo with the move command of
  [The project board](../shared/issues.md#the-project-board). The issue can then start at the next read of the board.
  For a set scope, that read is an event read, as [The event reads of a set scope](#the-event-reads-of-a-set-scope)
  says.

  The record of the find holds one entry for each raised issue. The entry holds the issue and its facts at the raise.
  The orchestrator keeps the record in its session. It writes no comment, no label and no file for the record, except
  the handoff file that
  [The handoff file of the orchestrator](handoff-orchestrator.md#the-handoff-file-of-the-orchestrator) gives.

  At each find, the orchestrator compares the facts of each issue outside Todo with the record. If the entry of the
  issue holds the same facts, the find raises nothing for the issue. If the issue has no entry, or its entry holds other
  facts, the find raises the issue. The record then holds an entry with the new facts. At each find, the orchestrator
  also drops the entry of each issue that is no longer an issue outside Todo. So if that issue later becomes an issue
  outside Todo again, the next find raises it.

  A rule that already asks or tells the user about an issue gives the raise of that issue. The find then raises nothing
  more for that issue. [The earlier-blocker offer](#pick-the-tickets) and [the outside-blocker offer](#pick-the-tickets)
  are such rules. If one of these offers asks the user about the issue or tells the user about it, this counts as the
  raise of the issue. The entry of the issue then holds the facts of that moment.

  The answer "leave it" to a question of the find keeps the entry. A "no" of the user to the earlier-blocker offer or to
  the outside-blocker offer also keeps the entry. So a later find raises nothing for the same facts.

  The record serves only the find. Each other rule keeps its own memory of what it asked.

  If a read of the find fails, [the failure rule](../shared/limits.md#the-failure-rule) applies. The find raises nothing
  and changes no entry, and it runs again at the next read of the board.

  Case 1: the card of #A is in In progress, and `tasker task status` lists no task for #A. At the start, after the start
  reads, the find puts #A in the question.

  Case 2: the user answers "leave it" for #A. A ticket lands, and #A has the same facts. The find after the read of the
  board raises nothing for #A.

  Case 3: #C has the label `on hold`, and its card is in Todo. The find at the start gives a report on #C. At the next
  landing, the find raises nothing for #C.

  Case 4: #D is an issue of the milestone. Its open blocker is an issue of "Docs", and no other rule offers to run it.
  The number of the blocker is not in the list of the open issues of the milestone. So the find gives a report on #D.

  Case 5: #F has one open blocker, an issue of the scope in Todo. The only blocker of #K is closed. The find raises
  neither #F nor #K for a blocker.

  Case 6: #G has no card. The find gives a report on #G, with no question and no move.

  Case 7: #G has no card and the label `on hold`. The label row is the first row that holds. So #G gets the report of
  that row, and the report names both facts.

  Case 8: #M has no card and an open blocker outside the scope. The no-card row is the last row, so the row of the
  blocker gives the raise. The report names both facts.

  Case 9: the find raised #C for the label `on hold`, and the card of #C is in Todo. Later the user removes the label,
  and #C is no longer an issue outside Todo. The next find drops the entry of #C. Later the user adds the label again.
  The next find raises #C again.

  Case 10: the find raised #A for its card in In progress, and `tasker task status` lists no task for #A. Later #A gets
  an open blocker outside the scope. The next find raises #A again, and the entry of #A then holds the new facts.

  Case 11: #E has an open blocker of an earlier milestone that no orchestrator runs. The earlier-blocker offer asks the
  user about #E. This counts as the raise of #E, so the find raises nothing more for #E.

  Case 12: the user says no to the earlier-blocker offer for #E. A later find with the same facts of #E raises nothing
  for #E.

  Case 13: a set scope of #H and #J. The card of #H is in In progress, and `tasker task status --issue` lists no task
  for #H. At the start, after the start reads, the find puts #H in the question. #J is closed, so the find covers only
  #H.

  Case 14: the same set. #H has an open blocker #K that the set does not name. #K is in the milestone of #H, and it is
  not ready to stack. #K is outside the scope. The outside-blocker offer asks the user about #K, and this counts as the
  raise of #H. The find raises nothing more for #H.

  Case 15: a set scope of #H and #J. #H has an open blocker #J, or an open blocker #E outside the set that is ready to
  stack. The find does not raise #H for that blocker.

  Case 16: the same set. The card of #H is in In progress, and `tasker task status --issue` lists a task of #H that
  another session started. That task counts as a task in flight, so the find does not put #H in the question.

  Case 17: the same set. #H is a held issue, and its card is in Todo. The find raises nothing for #H.

- Run at most `maxTaskSubagents` task subagents at the same time, one ticket for each task subagent. A task subagent for
  one task change takes a free slot. So does an ended task subagent whose slot the orchestrator freed. If all slots are
  in use, the command waits for a free slot.

  The count of slots is the key `sessions.orchestrator.maxTaskSubagents` of the repo, a whole number above 0. The
  orchestrator reads it with `tasker show-config --repo <key>` and takes `.sessions.orchestrator.maxTaskSubagents` from
  the output. It reads it at each pass of the fill rule, at each check for a free slot before a hold of
  [the parent-hold rule](#the-parent-hold-rule), and at each pick of a slot. One read serves the decisions of one pass.
  A read fails when the exit code is not 0 or when the output is not JSON. It also fails when the output gives a value
  of `.sessions.orchestrator.maxTaskSubagents` that is not a whole number above 0. The key has no default. A read that
  gives no value counts as a failed read. After a failed read, [the failure rule](../shared/limits.md#the-failure-rule)
  applies. Then the count for that decision is 3. A lower count stops no task subagent that runs. The orchestrator
  starts no new task subagent until the count of task subagents that hold a slot is under the new count.

  The fill rule is the lower limit for the slots of the quota rules. When no task subagent holds a slot and no hold of
  [the parent-hold rule](#the-parent-hold-rule) keeps it, the slot is free. A ticket that can start is a ticket of the
  scope with each fact of "A ticket that can start now" of [the open-question rule](#the-open-question-rule). The fill
  rule does not need the first fact of that term, a free slot or a kept slot.

  While a ticket can start, the orchestrator keeps each slot full. At the start of the orchestrator and after each event
  that frees a slot, it reads the board. Then it starts a ticket for each free slot, one by one, until each slot is full
  or no ticket can start. The bullet "Each time a ticket lands, read the board again" gives the events.

  The orchestrator picks each ticket by the order of the bullet of a live security gap and of the full priority rule. It
  does not ask the user which ticket to start. It offers no list of tickets for a free slot, and it waits for no answer.

  A rule that stops a start still wins over the fill rule. These are the gates:

  - The pi gate
  - The ban of [A failed CI run](../task-subagent/ci-wait.md#a-failed-ci-run)
  - The ban on a new ticket after the suggestion of a handoff, in
    [The landing count](handoff-orchestrator.md#the-landing-count)
  - [A ticket on hold](#a-ticket-on-hold)
  - The shared-file bullet
  - [The stacking rule](#the-stacking-rule)
  - The bullet of a manual-steps issue
  - [The open-question rule](#the-open-question-rule)
  - The move rule
  - [The link offer](#the-link-offer)
  - The earlier-blocker offer

  For a ticket that a gate holds back, the slot stays free. The orchestrator starts the next ticket in that order that
  the gate does not hold back. A ticket with an open question of [the open-question rule](#the-open-question-rule) keeps
  its place in that order, as that rule says. A ticket that waits for its parent under
  [the stacking rule](#the-stacking-rule) takes no slot. A ticket with no such parent still starts.

  Each question that a gate or another rule of [the orchestration pages](../../orchestrator.md) requires stays. The fill
  rule bans only a question that offers a choice among tickets that can start. A question of the bullet of a live
  security gap stays, for a task in flight that holds the shared file. A question about a move of an issue into another
  milestone stays too, as [the move paragraph](#pick-the-tickets) of the first bullet says. While the answer to a
  question waits, the next ticket in that order takes the free slot. See
  [the open-question rule](#the-open-question-rule).

  If fewer tickets can start than there are free slots, the orchestrator starts the tickets that can start and waits for
  no more tickets. At its next read of the board, it starts a ticket that can then start. The fill rule does not raise
  the number of slots.

  The reason for the fill rule: a free slot can stay unused for a long time while a ticket can start.

- The pi gate: while [the pi wait](quota.md#the-pi-wait) lasts, the orchestrator starts no task subagent for a ticket of
  a repo whose role `plan` has the provider `pi`. The gate does not hold back a new session for a task of the pi wait.
  It also does not hold back a task subagent for one task change, because the user asked for that command.

  In the pi wait, the orchestrator reads the roles before each start of a new ticket, with the command of
  [The pi warning](quota.md#the-pi-warning). This one read serves the gate and the warning. If the read fails,
  [the failure rule](../shared/limits.md#the-failure-rule) applies, and the orchestrator does not start the ticket at
  that moment. The pi warning says which outputs are a failed read, and when the orchestrator needs no read.

  The gate wins over each bullet and rule of this page that starts a ticket. These are the earlier-blocker offer, the
  priority rule, the bullet of a live security gap, the stacking rule, the parent-hold rule and the link offer. For a
  ticket that the gate holds back, send no hold of [the parent-hold rule](#the-parent-hold-rule) and make no offer.

- The pi warning: while the pi wait lasts, the orchestrator gives [the pi warning](quota.md#the-pi-warning) before the
  start of each new ticket of a repo with a `pi` role. The orchestrator applies the pi gate first. For a ticket that the
  gate holds back, the orchestrator gives no warning. The start does not wait for an answer of the user.

- A ticket that closes a live security gap goes first. A live security gap is a
  [security gap](../task-subagent/review-findings.md#review-findings) that exists now on `origin/main` or on the
  machine. Whether a gap is live is a judgment. The judgment is open on purpose, and the session that orders the tickets
  makes it.

  This order holds among the tickets of the scope that can start. It wins over the priority rule and over
  [the link offer](#the-link-offer). When the next bullet lets only one ticket run, this ticket takes the slot. No
  blocked-by link puts it behind a ticket that it does not need. If a task in flight already holds the shared file, the
  orchestrator asks the user what to do with that task.

- Do not run two tickets at the same time when both edit the same shared file, for example a file under `test/helpers/`
  or `docs/dev/code/code-conventions.md`. Start the second ticket after the first one lands. In this bullet, to change a
  file also means to add, move or delete it. This bullet and [the link offer](#the-link-offer) count two kinds of files
  of a ticket before its start: the files that the Requirements section or the Docs section of the issue asks to change,
  and each file that a hint of the orchestrator for the first refine asks the ticket to change. Examples are `AGENTS.md`
  for the index entry of a page and `docs/orchestrator.md` for the list "The pages". The reason to count hint files: a
  hint can make tickets share a file, and then they need a landing order. Each other file that the issue names does not
  count. Examples are a file that the issue names only as the target of a link, as context or in its Out of scope
  section. The orchestrator judges whether an item of the Requirements section or the Docs section asks to change a
  file. The judgment of the orchestrator is open on purpose. If a ticket can start except for this bullet, because it
  shares a file with a task in flight of the same scope, [the link offer](#the-link-offer) applies. This bullet covers
  two tickets of the scope of the orchestrator. For a task in flight outside the scope, for example a task of another
  milestone, [the overlap rule](land-the-work.md#the-overlap-rule) applies instead. For a stacked ticket and its parent,
  [the stacking rule](#the-stacking-rule) wins.

  If two tickets edit only different places of each shared file, the second ticket can start. The first ticket can still
  be in flight then. The ticket that lands second runs `tasker task update-branch`, as
  [the overlap rule](land-the-work.md#the-overlap-rule) says. In this bullet, a place is a section or a list entry of a
  doc. A doc is a Markdown file of the repo, for example `AGENTS.md` or a file under `docs/`.

  Two different sections of one doc are different places. A section is the text under one heading of any level, up to
  the next heading. The text before the first heading is also a section. Two entries of one list are also different
  places, for example two entries of the index of `AGENTS.md` or two bullets of one section. Two new entries at one
  place of a list, for example both at its end, are one place. Two rows of one table are one place.

  A ticket that moves, splits or renames the doc edits each place of it. A change of the form or the layout of the whole
  doc also edits each place. A change of a heading line is an edit of its section. The orchestrator judges the places of
  each ticket from the items and the hints that this bullet counts. This judgment is open on purpose. If the
  orchestrator cannot name the places of a ticket, the sentence "Start the second ticket after the first one lands."
  applies.

  The user decided the case of different places on 2026-11-12. The reason is in the bullet of
  [The blocked-by links](../issue-subagents.md#the-blocked-by-links) that starts "The planner gives each parallel line
  of work". The cost: a clash of meaning between two places shows late, in the review or the diff read of the ticket
  that lands second. Two edits on lines next to each other can still give a conflict at `tasker task update-branch`.
  [docs/dev/task-subagent/rebase-conflicts.md](../task-subagent/rebase-conflicts.md) gives the steps for such a
  conflict. Before that day, this bullet counted the whole file.

- The move rule: a moving ticket is a ticket that moves or splits a whole shared file, for example the split of
  `test/helpers.ts` into the folder `test/helpers/` on #140. The orchestrator starts a moving ticket only after each
  task in flight that changes that file has landed. This rule covers the tasks of every milestone, except a parked task
  (see [the defer rule](#the-defer-rule)). For the start of a moving ticket, this rule wins over the shared-file bullet.
  [The overlap rule](land-the-work.md#the-overlap-rule) gives the steps that list the tasks in flight and their files.
  The reason: a moving ticket changes each line of the file. As a result, a ticket that lands later in that file causes
  a rebase conflict in each commit, or one more refine before `tasker task approve`.
  [The stacking rule](#the-stacking-rule) gives one exception for a parent.
- If a task in flight that changes the file of a moving ticket is far from landing, for example in
  `awaiting_plan_review`, the orchestrator asks the user. The user decides whether the orchestrator waits or starts the
  moving ticket now. The orchestrator follows
  [A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user). If the user answers "start now",
  [the overlap rule](land-the-work.md#the-overlap-rule) says whether the moving ticket and that task in flight get a
  landing order.
- When a ticket starts, the orchestrator reads stdout from `tasker task start`. If stdout contains
  `moved the card of <issue key> to "<option>" on the tracker`, the orchestrator skips its own move. Otherwise, the
  orchestrator moves the card to In progress with the move command of
  [The project board](../shared/issues.md#the-project-board). The board moves the card to Done when `tasker task finish`
  closes the issue.
- The end: after the last work of the scope, the orchestrator does the steps of
  [The end of an orchestrator](#the-end-of-an-orchestrator). Do not write the issues of the next milestone.

### The event reads of a set scope

An event read is the read of the board that an orchestrator of a set scope does right after one of the events in this
subsection. An orchestrator of a set scope has no board watch job, so it reads the board at events. The cost of that
choice is in [A set scope has no board watch job](../../orchestrator.md#a-set-scope-has-no-board-watch-job).

The terms ready ticket, live task and end reads have the meanings of
[The end of an orchestrator](#the-end-of-an-orchestrator).

The orchestrator reads the board right after each of these events:

1. A word of the user that can let an issue of the set start. The decision "move" on a card outside Todo, the end of a
   hold of a ticket, the answer for a held issue and the answer to an open question are examples. The orchestrator
   judges whether a word is such a word. This judgment is open on purpose.
2. A word of the user that asks for a read of the board.
3. The result of a planner subagent that reports a posted change that an issue of the set waited for, for example a body
   edit that an open question asks for. The orchestrator judges whether an issue waited for the change. This judgment is
   open on purpose. In the wait of [The end of an orchestrator](#the-end-of-an-orchestrator), the end reads take the
   place of this read.
4. The end of a hold before an install, also when the orchestrator is the installer. In the wait, the end reads take the
   place of this read.
5. An end read that finds a ready ticket. This covers all end reads, also after a hold before an install and after a
   planner result.

The read comes after the steps of the event, for example the move of the card. The orchestrator or its write subagent
does these steps. For a write subagent,
[The read of the board after a removal](../question-pane/question-pane.md#the-read-of-the-board-after-a-removal) gives
the states. These states hold for each write subagent that does a step of one of these events, also a write subagent
that no question pane request started.

The fill rule applies after each event read. Each rule that stops a start still wins. If a read fails,
[the failure rule](../shared/limits.md#the-failure-rule) applies. The orchestrator tells the user the command and the
error.

Each other read of the board that the docs give to an orchestrator of a set scope stays, also a read that this page does
not name. A rule that acts "at the next read of the board" acts, for a set scope, at the next event read or at the next
read that another rule gives.

In the wait of [The end of an orchestrator](#the-end-of-an-orchestrator), an orchestrator of a set scope stays idle
until an event. A read of the board starts each ticket that can start. If that read starts no ticket and finds no live
task and no ready ticket, the end starts again.

### The stacking rule

A blocker is an issue that blocks the ticket. The orchestrator can start a ticket when each blocker is closed or is
ready to stack. A blocker of another milestone counts the same way. A chain is a row of tickets in which each ticket
blocks the next one.

The stack is the default. The orchestrator starts a ticket at the first moment that this rule allows. That moment comes
when these facts are true:

- Each blocker of the ticket is closed or is ready to stack.
- The checks of this rule pass: the wait cases, the check of the tip of the base of the parent and the wait for a fix
  round of the parent.
- A [slot](quota.md#the-delay-of-each-task-subagent) is free, or the orchestrator keeps a slot for the ticket, as
  [the parent-hold rule](#the-parent-hold-rule) says.

The other rules of [Pick the tickets](#pick-the-tickets) still apply. The orchestrator does not wait for the landing of
the parent. The reason: a chain that waits for each parent to land can run slower than the user wants. On 2026-10-17,
the Docs orchestrator waited in this way. The user said: "Stack one as soon as you can".

The user can tell the orchestrator to wait for each landing, for example to test a new version of tasker on a few
tickets. Then the word of the user wins over the default stack until the user ends it. On 2026-10-24, the user said: "we
are going slow right now to dogfood a couple of issues to test the new version".

A ready state is one of these states: `awaiting_work_review`, `reviewing`, `reviewed` or `accepted`. A blocker is ready
to stack when its issue is open, its task is in the same repo, and `tasker task show <blocker issue>` prints a ready
state. `tasker task start` then bases the new task on the branch of the blocker.

The orchestrator waits in these cases:

- The blocker is in `executed`, `verifying`, `merging`, `landed`, `finishing` or `cleanup_failed`. Such a blocker is
  minutes from a ready state or from its close. A start now makes a task without the work of the blocker.
- The blocker is in any other state.
- Two or more blockers of the ticket are open. The ticket waits until at most one is open, because `tasker task start`
  refuses two ready blockers.

Before the orchestrator starts a stacked ticket, it makes sure that the branch of the parent contains the tip of the
base of the parent. The orchestrator first runs `git fetch --multiple tasker origin` in its local clone. Then the
orchestrator reads `<parent tip>` with `git rev-parse --verify tasker/<parent branch>`, as
[the shared-clone rule](../shared/limits.md#the-shared-clone-rule) says. The orchestrator reads `<base tip>` the same
way with `git rev-parse --verify origin/<base branch>`, with the base of
[the base rule](../task-subagent/run-one-ticket.md#the-base-rule) for the parent. The orchestrator then runs the
`git merge-base --is-ancestor` step of [the diff read](../task-subagent/run-one-ticket.md#the-diff-read) as
`git merge-base --is-ancestor <base tip> <parent tip>`.

If the exit code is 1, the orchestrator tells the task subagent of the parent to run `tasker task update-branch`.

The commands of the check are the fetch, the two hash reads and `git merge-base --is-ancestor`. If a command of the
check fails, or the exit code of `git merge-base --is-ancestor` is not 0 and not 1,
[the failure rule](../shared/limits.md#the-failure-rule) applies to the orchestrator. Then the stacked ticket does not
start at that moment.

If the review loop 1 of the parent has findings, or the diff read of the parent finds work, the orchestrator waits. It
waits until the task subagent of the parent ends that round and the parent is in a ready state again. The orchestrator
tells the task subagent of the parent to do that round. A fix as a new commit on top of the parent is better than a
fixup, because a fixup rewrites the commits under the stacked ticket. While the parent ends its update or its fix round,
the orchestrator starts no stacked ticket on this parent. Other tickets start as the other rules say.

The order of the orchestrator wins over the hold of [the parent-hold rule](#the-parent-hold-rule) for the
`tasker task update-branch` of the check and for the fix round. For the findings of review loop 1, the fix round is the
refine of step 8 of [Run one ticket](../task-subagent/run-one-ticket.md#run-one-ticket). It includes the commands after
it, up to the next ready state. For the work of the diff read, the fix round is
`tasker task review <issue> "<feedback>"` of [the add-work rule](../task-subagent/run-one-ticket.md#the-add-work-rule)
and the commands after it, up to the next ready state. After the next ready state, the hold stays for each later
command.

On 2026-10-17, the user decided for #172: "do the `update-branch` before starting stacked children".

If the orchestrator plans to start a ticket on a blocker that is not ready to stack yet,
[the parent-hold rule](#the-parent-hold-rule) applies.

The orchestrator reads the states at these moments:

- Each time it reads the board
- Before each start
- After a report of a ready state
- After a new link of [the link offer](#the-link-offer)
- When it frees a slot for a reason other than a landing, as [Delete the job](quota.md#delete-the-job) says

A report of a ready state says that a task is in a ready state of [the stacking rule](#the-stacking-rule). The report
can come from a task subagent or from another orchestrator. A report from another orchestrator comes through the
messages of [the hold rule](land-the-work.md#the-hold-rule) or of [the stacked-ticket rule](#the-stacked-ticket-rule).
The sender sends only the reports that those rules already give, and a refused message or a missing answer is out of
scope (#164).

After a report of a ready state, the orchestrator lists the open issues that the task blocks:
`gh issue view <issue> --json blocking -q '.blocking.nodes[] | select(.state == "OPEN") | .number'`. If the output is
empty, no ticket waits on the task, and the step is complete. For a milestone scope, the orchestrator reads the
milestone of each issue of the list: `gh issue view <blocked issue> --json milestone -q '.milestone.title'`. It keeps
the tickets of its milestone. For a set scope, it keeps the issues of the set. If such a ticket can start by this rule
and by the other rules of [Pick the tickets](#pick-the-tickets), the orchestrator starts it. If a command fails,
[the failure rule](../shared/limits.md#the-failure-rule) applies. Then no ticket starts at that moment. The tickets wait
until the next read of the board or the next start.

Two exceptions apply to a stacked ticket and its parent:

- The shared-file bullet does not stop the start, because the stacked task builds on the change of the parent. For each
  other task in flight, the bullet stays.
- The move rule still wins. A moving ticket does not start while another task in flight changes its file. The parent
  alone does not block a stacked moving ticket, because the stacked task holds the change of the parent.

### The stacked-ticket rule

A stacked ticket is a ticket that `tasker task start` based on the branch of a blocker. Its parent is the ticket of that
blocker. The stacked orchestrator is the orchestrator of the stacked ticket. The parent orchestrator is the orchestrator
of the parent.

Before a stacked ticket starts, [the parent-hold rule](#the-parent-hold-rule) can hold the parent. For the output of
`tasker task start` when the parent is not ready to stack, see
[the facts of the installed tasker](../shared/tasker-commands.md#the-facts-of-the-installed-tasker).

When a stacked ticket starts, the stacked orchestrator does these steps:

1. Set a landing order with the parent as the earlier ticket, as [Land the work](land-the-work.md#land-the-work) says.
   Do this also when the parent belongs to another orchestrator.
2. Tell the stacked task subagent that the ticket is stacked, and name the parent.
3. For a file that the parent changes, tell the stacked task subagent that the fourth case of
   [the stop rule](../task-subagent/plan-review.md#the-stop-rule) does not apply, because the stacked task builds on
   that change.

These rules apply to a stacked ticket and its parent. The user decided them on 2026-10-16.

- This rule wins over [the Docs rule](land-the-work.md#the-docs-rule) and over the landing order that
  [the overlap rule](land-the-work.md#the-overlap-rule) sets. The stacked orchestrator sets the landing order with the
  parent first, and the wait rules of [Land the work](land-the-work.md#land-the-work) apply. The Docs rule still covers
  each other shared file.
- The pair has no swap, because `tasker task merge` refuses a stacked task. The bullet "If the orchestrator changes the
  landing order" and the bullet "Only the user changes a landing order of the overlap rule" do not apply to the pair.
- If the user postpones the parent (see [the defer rule](#the-defer-rule)), the stacked task cannot land. The stacked
  orchestrator then asks the user to choose: wait, or abort the stacked task. On the choice of the abort, the stacked
  orchestrator sends `tasker task abort` to the task subagent of the stacked task, as
  [the orchestrator-command rule](../shared/tasker-commands.md#the-orchestrator-command-rule) says.
- At the start of a stacked ticket, the parent is in `awaiting_work_review` or a later state, so
  [the hold rule](land-the-work.md#the-hold-rule) does not apply at once. If a refine of step 8 of
  [Run one ticket](../task-subagent/run-one-ticket.md#run-one-ticket) moves the parent back to `awaiting_plan_review`,
  the hold rule applies as written.
- If the parent belongs to another orchestrator, the stacked orchestrator uses the messages of the hold rule. When the
  stacked ticket starts, the stacked orchestrator sends one message with `SendMessage` to the parent orchestrator, as
  the hold rule does when the hold starts. The stacked orchestrator finds the parent orchestrator as
  [The orchestrator of a task](../../orchestrator.md#the-orchestrator-of-a-task) says. If the find fails,
  [the failure rule](../shared/limits.md#the-failure-rule) applies, no message of the hold rule goes out, and the
  stacked orchestrator tells the user. Then the parent orchestrator sends two reports to the stacked orchestrator with
  `SendMessage`. The first report comes when the parent task is in `awaiting_work_review` or a later state. The second
  report comes when the issue of the parent closes. A refused request or a missing answer is out of scope (#164).

### The parent-hold rule

This rule covers the parent of a stacked ticket before the stacked ticket starts.
[The stacking rule](#the-stacking-rule) gives the ready states. The task subagent of the parent moves its task out of a
ready state with the refine of step 8 of [Run one ticket](../task-subagent/run-one-ticket.md#run-one-ticket). It also
moves its task out of a ready state with `tasker task review <issue> "<feedback>"` of
[the add-work rule](../task-subagent/run-one-ticket.md#the-add-work-rule), `tasker task update-branch` or
`tasker task merge`. `tasker task merge` moves the task from `accepted` to `merging` and `landed`. A refine of step 8
can move the parent out of a ready state before the task subagents of stacked tickets run `tasker task start`.
`tasker task start` then refuses them (see
[the facts of the installed tasker](../shared/tasker-commands.md#the-facts-of-the-installed-tasker)).

The orchestrator plans to start a stacked ticket on a parent that is not ready yet. It tells the task subagent of the
parent to hold. The hold of a parent that belongs to another orchestrator is out of scope. The hold lasts until the
orchestrator tells the task subagent of the parent that the hold ended. A message to a task subagent that has ended
starts the task subagent again (see ["Terms" in "Quota"](quota.md#terms)). If the task subagent of the parent gets the
message while a command runs, the task subagent lets the command end and keeps the hold. If the task subagent of the
parent gets the message while it waits for an answer or a next step, it keeps the hold. Then the task subagent of the
parent ends its turn again, as [the answer-wait rule](../shared/limits.md#the-answer-wait-rule) says.

The orchestrator sends the hold only when a [slot](quota.md#the-delay-of-each-task-subagent) is free for the stacked
ticket. If no slot is free, the orchestrator sends no hold (see the bullet "Run at most `maxTaskSubagents` task
subagents at the same time" of [Pick the tickets](#pick-the-tickets)). The reason: a hold with no free slot stalls a fix
round of the parent and starts nothing.

When the orchestrator sends the hold, it keeps that free slot for the planned stacked ticket. A kept slot is not free
for another hold or for the start of another ticket. While the hold runs, the orchestrator counts the kept slot as one
of the task subagents of the bullet "Run at most `maxTaskSubagents` task subagents at the same time" of
[Pick the tickets](#pick-the-tickets). As a result, the orchestrator sends at most one hold for one free slot. For a
second planned stacked ticket, on the same parent or on another parent, the orchestrator needs one more free slot.

When the orchestrator starts the task subagent of the stacked ticket, it gives that task subagent the kept slot. From
then on, the slot is the slot of that task subagent and no longer a kept slot. While the hold runs, the kept slot wins
over the bullet "When the orchestrator starts a task subagent" and over the sentence "Then the next task subagent that
starts takes the slot." of [The delay of each task subagent](quota.md#the-delay-of-each-task-subagent). If the hold ends
before the orchestrator starts the task subagent of the stacked ticket, the kept slot is free again. The user decided
this on 2026-10-24.

If no slot is free, the orchestrator keeps no record of the planned start. After the orchestrator frees a slot, as
[Delete the job](quota.md#delete-the-job) says, it applies the stacking rule and this rule again. It does this at its
next read of the states of [the stacking rule](#the-stacking-rule). If the parent is still not ready to stack then, the
orchestrator sends the hold at that moment.

While the hold runs, the task subagent of the parent continues
["Run one ticket"](../task-subagent/run-one-ticket.md#run-one-ticket). After `tasker task verify` passes, the task
subagent of the parent continues with `tasker task review`, because `reviewing` and `reviewed` are ready states. The
task subagent of the parent also runs `tasker task dismiss-review` and `tasker task accept`, because the task stays in a
ready state.

Before a command that moves the task out of a ready state, the task subagent of the parent
[stops](../shared/limits.md#the-answer-wait-rule). The report gives the state of the task and says that the task
subagent holds. If `SendMessage` fails, the task subagent of the parent puts the report in its final answer.

This report is a report of a ready state of the stacking rule. The orchestrator then does the steps of the paragraph of
[the stacking rule](#the-stacking-rule) that starts "After a report of a ready state".

While the hold runs, the task subagent of the parent waits in place of the command at each of these places:

- The refine of step 8 of [Run one ticket](../task-subagent/run-one-ticket.md#run-one-ticket)
- `tasker task review <issue> "<feedback>"` of the add-work rule, also when
  [the diff read](../task-subagent/run-one-ticket.md#the-diff-read) finds work
- `tasker task update-branch` of step 9 and of the diff read
- The early update of [Review findings](../task-subagent/review-findings.md#review-findings)
- `tasker task update-branch` of the bullet of [Land the work](land-the-work.md#land-the-work) that starts "If a refine,
  or the `tasker task review <issue> "<feedback>"` of the add-work rule, must change a file"
- `tasker task update-branch` of the bullet "When the issue of the earlier ticket is closed" of Land the work
- `tasker task update-branch` of [the comeback rule](../task-subagent/run-one-ticket.md#the-comeback-rule)
- `tasker task merge` of step 9

The orchestrator reads `tasker task show <stacked issue>` of each stacked ticket after each report of the task subagent
of that stacked ticket, for example the run-end report of `tasker task plan` (see
["When there is no reset time yet" in "Quota"](quota.md#when-there-is-no-reset-time-yet)). Before `tasker task start`,
the stacked ticket has no task, so the orchestrator waits for such a report before the read. The read does not follow a
stop report of step 2 of ["Run one ticket"](../task-subagent/run-one-ticket.md#run-one-ticket), because such a report
ends the hold at once. If `tasker task show <stacked issue>` fails,
[the failure rule](../shared/limits.md#the-failure-rule) applies, and the hold stays.

The orchestrator ends the hold in these cases:

- `tasker task show <stacked issue>` of each stacked ticket prints the branch of the parent on its `base:` line, in the
  form `refs/heads/<parent branch>` of [the base rule](../task-subagent/run-one-ticket.md#the-base-rule).
- The start of a stacked ticket fails. A stop report of step 2 from the task subagent of a stacked ticket counts as a
  failed start. The orchestrator then ends the hold at once, with no read of `tasker task show <stacked issue>`.
  Examples are the refusal `blocking issue is still open`, after which no task exists, and a missing
  `based on <key>'s branch` note, after which the stacked task stays in `workspace_ready`.
- The issue of the parent closes.
- The orchestrator drops the planned start of the stacked ticket, for any reason. The orchestrator then ends the hold at
  once, as for a failed start, with no read of `tasker task show <stacked issue>`. One example is a defer of the stacked
  ticket, as [the defer rule](#the-defer-rule) defines a defer. Another example is a stop of the start by the
  broken-test ban of [Pick the tickets](#pick-the-tickets). The ban does not stop the start of the broken-test issue
  itself.

The orchestrator reads the state of the issue of the parent with `gh issue view <parent issue> --json state -q .state`.
It does this read after each report of the task subagent of the parent or of the task subagent of a stacked ticket. It
also does this read each time it reads the board after a landing ([Pick the tickets](#pick-the-tickets)). The command
prints `CLOSED` for a closed issue. If the command fails, the failure rule applies, and the hold stays.

When the hold ends, the orchestrator reads the state of the parent task with `tasker task show <parent issue>`, as the
bullet of Land the work that starts "Before the orchestrator sends added work or an answer" says. If
`tasker task show <parent issue>` fails, the failure rule applies, and the hold stays. Otherwise, the orchestrator tells
the task subagent of the parent that the hold ended. If the hold ended because the start of a stacked ticket failed, the
orchestrator also reports the failure to the user. After the message that the hold ended, the task subagent of the
parent continues ["Run one ticket"](../task-subagent/run-one-ticket.md#run-one-ticket) from the command where it
stopped.

### The link offer

This rule covers a ticket of the scope of the orchestrator. The ticket can start, except for the shared-file bullet of
[Pick the tickets](#pick-the-tickets). The ticket shares a file with a task in flight of the same scope, and it has no
blocked-by link to the issue of that task. The files of the ticket are the files that the shared-file bullet of
[Pick the tickets](#pick-the-tickets) counts. A ticket that waits for another reason gets no offer until it can start
except for the shared file. Examples are a blocker that is not ready to stack, and two or more open blockers. A link to
a task outside the scope is out of scope. [The overlap rule](land-the-work.md#the-overlap-rule) covers that case.

If the user told the orchestrator that a planner of the scope adds the blocked-by links, the orchestrator makes no link
offer. The orchestrator also adds no blocked-by link itself. The user can still ask the orchestrator for a link, as the
decline bullet below says. Then the orchestrator does the steps of the approve bullet, and the bullets for a failed
`gh issue edit` and for a skipped write also apply. For a ticket in flight,
[The reads before the write](../shared/issues.md#the-reads-before-the-write) gives the override by a word of the user.
If the ticket is open, is not in flight and has no link, the orchestrator follows the shared-file bullet of
[Pick the tickets](#pick-the-tickets).

The orchestrator counts a new link of the planner at its next read of the states of
[the stacking rule](#the-stacking-rule). Two of these reads come before each start and each time the orchestrator reads
the board. With a new link, the orchestrator starts the ticket or lets it wait as
[the stacking rule](#the-stacking-rule) says, and [the parent-hold rule](#the-parent-hold-rule) applies as it says. On
2026-10-17, the Docs orchestrator offered the user the link to #244 on #252. The user answered that the planner
`planning-docs` adds the links.

The orchestrator offers the user a link: the ticket is blocked by the issue of that task. The orchestrator follows
[A decision of the user](../shared/working-with-the-user.md#a-decision-of-the-user).

- If the user approves, the orchestrator adds the link as
  [The reads before the write](../shared/issues.md#the-reads-before-the-write) of issues.md says. Its plain write is
  `gh issue edit <ticket> -R <repo> --add-blocked-by <issue of the task>`. If `gh issue edit` succeeds, the orchestrator
  reads the states of the blockers of the ticket at once. If the ticket can start by
  [the stacking rule](#the-stacking-rule) and by the other rules of [Pick the tickets](#pick-the-tickets), the
  orchestrator starts it. Otherwise, the ticket waits. For example, [the stacking rule](#the-stacking-rule) makes the
  ticket wait while the task is not ready to stack. When the task is ready to stack, the ticket can start as a stacked
  ticket on the task. For that pair, [the stacking rule](#the-stacking-rule) wins over the sentence "Start the second
  ticket after the first one lands." of the shared-file bullet. [The stacked-ticket rule](#the-stacked-ticket-rule) then
  sets the landing order, with the task first.
- If `gh issue edit` fails, [the failure rule](../shared/limits.md#the-failure-rule) applies. The ticket has no new
  link.
- If `tasker task status`, the read of the state or a read of the walk fails, the ticket has no new link.
  [The failure rule](../shared/limits.md#the-failure-rule) applies, with the command and the error. Then the bullet that
  starts "If the user declines, or if `gh issue edit` fails" applies, as for a failed `gh issue edit`. As a result, the
  orchestrator makes no new offer for that ticket and that task.
- If the session skips the write because the walk finds a cycle, the ticket has no new link. The bullet that starts "If
  the user declines, or if `gh issue edit` fails" applies, as for a failed `gh issue edit`. As a result, the
  orchestrator makes no new offer for that ticket and that task.
- If the session skips the write because the ticket is in flight or closed, the link offer ends for the ticket. The
  shared-file bullet does not apply to it. The orchestrator tells the user, as The reads before the write says. The
  orchestrator makes no new offer for that ticket and that task. These rules hold only while the ticket is in flight or
  closed. When the ticket is open again, is not in flight and has no link (for example after an abort of its task), the
  shared-file bullet and the link offer apply to it.
- A task of the ticket can start between the read and the write, and the link can still land. Then the race paragraph of
  The reads before the write applies. The orchestrator removes the link and tells the user one time that the link was a
  race. The success steps of the approve bullet do not run. The ticket is in flight, so the bullet for a ticket in
  flight or closed applies, with no second message. If the remove fails,
  [the failure rule](../shared/limits.md#the-failure-rule) applies.
- If the user declines, or if `gh issue edit` fails, the shared-file bullet applies, and the ticket starts after the
  task lands. The stacking rule still applies to the other blockers of the ticket. After that answer or that failure,
  the orchestrator makes no new offer for that ticket and that task. The user can still ask for the link at any time.
- In each case, the move rule of [Pick the tickets](#pick-the-tickets) still wins. For a stacked ticket, the second
  exception of [the stacking rule](#the-stacking-rule) says this.

The offer comes only when the ticket can start except for the shared file. As a result, the ticket has no other open
blocker, or one other open blocker that is ready to stack. If the ticket has no other open blocker, the steps of the
approve case apply. If the ticket has one, and the user approves, the ticket has two open blockers. It waits until at
most one is open, as [the stacking rule](#the-stacking-rule) says. Then the stacking rule applies to the blocker that
stays open.

### The open-question rule

The orchestrator reads the issue of a ticket right before the start, with
`gh issue view <number> --json body,comments,updatedAt`. It does this read only for a ticket that can start now. In the
comments, only a comment of the account of the orchestrator counts, as
[the issue check](../task-subagent/plan-review.md#the-issue-check) says. If the command fails,
[the failure rule](../shared/limits.md#the-failure-rule) applies, and that ticket does not start.

A ticket that can start now is a ticket with each of these facts:

- A slot is free, or the orchestrator keeps a slot for the ticket, as [the stacking rule](#the-stacking-rule) says. The
  ticket gets that slot.
- The ticket comes next for the slot under the full priority rule of Pick the tickets. The tickets that the third item
  or a kept result of a read stops do not count for this order. A ticket whose issue holds an open question of this rule
  still counts, as the paragraph of such a question says.
- Each other rule of the orchestration pages that needs no read of the issue lets the ticket start. Examples are the
  stacking rule, [A ticket on hold](#a-ticket-on-hold), the pi gate and the ban of
  [A failed CI run](../task-subagent/ci-wait.md#a-failed-ci-run).

Until a ticket can start now, the orchestrator reads no body and no comment of its issue for its start. This also holds
at each read of the board. The order of Pick the tickets uses only the board and the kept results of a read, for example
the field `Priority`. This also holds for the judgment of a live security gap in the bullet that starts "A ticket that
closes a live security gap". Other rules can still read an issue at other times, for example A ticket on hold at the end
of a hold. The reason: a read ahead of the start costs tokens, and its result can wait for hours or days.

Right after the read, the orchestrator applies each rule that needs the text of the issue. Examples are the bullet of a
manual-steps issue, the shared-file bullet, the move rule, [the link offer](#the-link-offer) and this rule.
[The prompt of a task subagent](#the-prompt-of-a-task-subagent) also takes the links of its comments from this read.
Each file that the shared-file bullet counts from the issue comes from this read. The compare before the start of
[the overlap rule](land-the-work.md#the-overlap-rule) also uses these files.

A rule that needs the text of the issue can stop the start, for example the shared-file bullet. Then the orchestrator
keeps the result of the read and the value of `updatedAt`. At each read of the board and before each later start of the
ticket, the orchestrator runs `gh issue view <number> --json updatedAt -q .updatedAt`. If the output is the kept value,
the orchestrator keeps the result, and a start uses it with no new read. If the output differs, the orchestrator drops
the kept result, and the next start reads the issue again. If the command fails,
[the failure rule](../shared/limits.md#the-failure-rule) applies, and that ticket does not start.

An issue can hold an open question that stops its start. The note of
[the change-of-scope comment](../task-subagent/plan-review.md#the-change-of-scope-comment) that starts
`## Open question after the change of scope` and the hold comment of [A ticket on hold](#a-ticket-on-hold) are forms of
such a question. Under the full priority rule, the orchestrator counts such a ticket as a ticket that can start. If that
ticket is next for a free agent, the orchestrator asks the user about the question. Before that, the orchestrator does
not ask, also with a free agent.

While the answer waits, the next ticket under the full priority rule takes the free agent. After the answer, and after
each body edit that the issue asks for, the ticket can start. For a set scope, the orchestrator also reads the board
after the answer and after each such body edit. Those reads are event reads, as
[The event reads of a set scope](#the-event-reads-of-a-set-scope) says. The read after the answer starts no ticket that
still waits for a body edit.

### The defer rule

To defer a ticket means that the user moves its issue to a later milestone, for example "Future". This rule covers a
deferred ticket that has a task in flight. A parked task is the task of such a ticket. On 2026-10-14, the user moved #34
from M5 to "Future" while its task was in `awaiting_plan_review`. The user did not want the task aborted, because
`tasker abort` deletes the work of the task subagent. When the user defers a ticket that has a task in flight, the
orchestrator does these steps:

1. Tell the task subagent of the ticket to end its work. A message to a task subagent that has ended starts the task
   subagent again (see ["Terms" in "Quota"](quota.md#terms)). The task subagent ends its work after its current `tasker`
   command ends. It runs no other `tasker` command, unless a later message of the orchestrator sends it a task change
   that the user asked for. Before its final report, it removes the task worktree as
   [the own-worktree rule](../shared/limits.md#the-own-worktree-rule) says. The remove changes no task, and the task
   keeps its state. Then it gives its final report.

   [The stopping-point case](handoff-orchestrator.md#the-stopping-point-case) of a handoff uses step 1 alone. The other
   steps of this rule do not apply there.

2. Leave the task in its state. Run no `tasker task abort` yourself. If the user asks for an abort, send
   `tasker task abort <issue>` to the task subagent of the ticket, as
   [the orchestrator-command rule](../shared/tasker-commands.md#the-orchestrator-command-rule) says.
3. Delete the jobs of the task subagent, as ["Delete the job" in "Quota"](quota.md#delete-the-job) says.
4. Move the issue to the milestone that the user names: `gh issue edit <number> --milestone "<milestone>"`.
5. Move the card of the ticket to Todo, with the move command of
   [The project board](../shared/issues.md#the-project-board). The ticket waits in Todo of its new milestone.
6. Post a comment on the issue that starts with `## Parked task`, with the findings of the final report. The next task
   subagent can start from them. Examples are the state of the task, the open plan questions, the answers so far and the
   facts that the task subagent tested. For a stacked task, the comment gives the start base of the last read when the
   work of the task subagent ended. The final report gives it, or says that the task subagent held none (see
   [the comeback rule](../task-subagent/run-one-ticket.md#the-comeback-rule)). Before the post, follow
   [the self-check rule](../shared/rules.md#docs) of rules.md.
7. List the open issues that the deferred issue blocks:
   `gh issue view <number> --json blocking -q '.blocking.nodes[] | select(.state == "OPEN") | .number'`. For each issue
   of the list, read its milestone: `gh issue view <blocked issue> --json milestone -q '.milestone.title'`. The command
   prints an empty line when the issue has no milestone. Keep the issues outside the new milestone of the deferred
   issue, also the issues with no milestone. If no issue is left, this step is complete. Otherwise, ask the user which
   of these links to remove. Most often the user removes all of them, so propose "remove all" as the default. Milestone
   numbers do not give the order of the milestones, so the user decides. For each link that the user names, run
   `gh issue edit <blocked issue> --remove-blocked-by <number>`. Then that issue can start, as
   [the stacking rule](#the-stacking-rule) says.

   If the new milestone is "Future", ask no question in this step. This paragraph then wins over the earlier sentences
   of this step. For each issue that the first command of this step lists, run
   `gh issue edit <blocked issue> --remove-blocked-by <number>`. Then list the open issues that the deferred issue waits
   for: `gh issue view <number> --json blockedBy -q '.blockedBy.nodes[] | select(.state == "OPEN") | .number'`. For each
   issue of that list, run `gh issue edit <number> --remove-blocked-by <blocker>`. The reason: an open issue that waits
   for an issue of "Future" waits with no end.

If a `gh` command of these steps fails, [the failure rule](../shared/limits.md#the-failure-rule) applies, and the
orchestrator does the other steps. The task keeps its state.

A parked task stays in flight in `tasker task status`. A task in flight is a parked task when the card of its ticket is
in Todo, because the card of a ticket that runs is in In progress. To read the column of the card, run
`gh issue view <number> --json projectItems -q '.projectItems[].status.name'`. The command prints `Todo` for a parked
task. [The overlap rule](land-the-work.md#the-overlap-rule), the move rule and the fourth case of
[the stop rule](../task-subagent/plan-review.md#the-stop-rule) leave out a parked task.

When the ticket comes back to the current milestone, the orchestrator starts a new task subagent for it, as
[Pick the tickets](#pick-the-tickets) says. The task subagent follows
[the comeback rule](../task-subagent/run-one-ticket.md#the-comeback-rule).

### A ticket on hold

A ticket on hold is an open ticket with the label `on hold`. Only a word of the user puts a ticket on hold or ends the
hold. The orchestrator adds the label with `gh issue edit <number> --add-label "on hold"`, and it removes the label with
`gh issue edit <number> --remove-label "on hold"`. If a removal of the label is denied, the orchestrator gives the user
the choices of [A denied command](../shared/tasker-commands.md#a-denied-command). The issue stays in its milestone. At
each read of the board and before each start, the orchestrator runs
`gh issue list --state open --label "on hold" --limit 1000 --json number`. If the read fails,
[the failure rule](../shared/limits.md#the-failure-rule) applies, and the orchestrator starts no ticket and makes no
offer until the read works.

A hold of a whole milestone is another rule, [A milestone hold](../shared/working-with-the-user.md#a-milestone-hold).

If the ticket has a task in flight, the orchestrator does the steps of [the defer rule](#the-defer-rule), with two
changes. Step 4 adds the label, and the milestone stays. In place of step 7, the orchestrator does the link removal of a
hold below. The task of a ticket on hold is a parked task.

A same-file link is one kind of soft blocker of
[The reads before the write](../shared/issues.md#the-reads-before-the-write). It is a blocked-by link that exists only
because both issues edit one file, or one place of a doc. The bullet of
[The blocked-by links](../issue-subagents.md#the-blocked-by-links) that starts "No session adds a blocked-by link" bans
new such links. Same-file links come from two places: the links that open issues already have, and the links that a word
of the user adds, as that bullet says. One example is a yes to [the link offer](#the-link-offer). A link for a real need
of code or docs is not a same-file link. The links of three bullets are also not same-file links: "A ticket that changes
the form or the layout", "A ticket that renames a doc ..." and "A manual-steps issue gets its links".

GitHub keeps no reason for a link. So the orchestrator judges each link from the Requirements and the Docs sections of
both issues. If the blocked issue cannot start before the ticket on hold lands, the link is not a same-file link. If the
blocked issue starts first and its body is then false, the link is also not a same-file link. This judgment is open on
purpose. If the orchestrator cannot tell the kind of a link, the link is not a same-file link.

The link removal of a hold removes the same-file links of a ticket on hold. The word of the user that puts the ticket on
hold is the approval of each removal. For a ticket with no task in flight, the orchestrator does these steps right after
it adds the label. If the label is already on the ticket, the orchestrator does not add it again. It then does the steps
at the word of the user. For a ticket with a task in flight, the steps come in place of step 7 of the defer rule.

1. List each open issue that the ticket blocks:
   `gh issue view <number> -R <repo> --json blocking -q '.blocking.nodes[] | select(.state == "OPEN") | .number'`. If
   the output is empty, the link removal ends.
2. Judge the kind of the link of each listed issue.
3. For each same-file link, do steps 1 and 2 of
   [The reads before the write](../shared/issues.md#the-reads-before-the-write) for the blocked issue. If the blocked
   issue is in flight or closed, skip its removal.
4. Remove each same-file link that step 3 does not skip. Run
   `gh issue edit <blocked issue> -R <repo> --remove-blocked-by <number>` alone in a plain call.
5. If step 4 removed a link, read the board at once.
6. Tell the user each removed link and each skipped removal with its reason. If other links exist, ask the user which of
   them to remove. Then remove each link that the user names, and read the board again.
7. A removed link of step 4 or step 6 can free an issue of another milestone. Send no message about it to a peer, as
   [The kinds of peer message](../../orchestrator.md#the-kinds-of-peer-message) says. The peer finds the freed issue at
   its next read of the board. An orchestrator of a milestone scope has a board watch job while no ticket of its scope
   waits for a slot, as [the board watch rule](../../orchestrator.md#the-board-watch-job) says. So an idle peer of a
   milestone scope finds the freed issue at the next fire of its board watch job, or at another read of the board. An
   orchestrator of a set scope has no job. It finds the freed issue at its next read of the board, which can be an event
   read. A peer with no job for a waiting ticket has each slot in use or kept. The freed issue can start only after a
   slot frees, and that event reads the board.

If the list of step 1 fails, [the failure rule](../shared/limits.md#the-failure-rule) applies, and no link changes. A
later word of the user can start the link removal again. If `tasker task status` or the read of the state fails, the
orchestrator skips that removal and tells the user. If a removal fails, the failure rule applies.

The task of an issue in flight already started, so its link no longer stops a start. A stacked task on the task of the
ticket on hold follows the postpone bullet of [the stacked-ticket rule](#the-stacked-ticket-rule).

The link removal adds no link. In a chain of three issues of one file, the middle issue can go on hold. Then the link
removal removes the link of the third issue and adds no link to the first issue. The shared-file bullet of
[Pick the tickets](#pick-the-tickets) then gives the order of the first and the third issue.

At the end of the hold, no session adds a removed link again. The ticket and each issue that the link removal freed then
follow the shared-file bullet and [the overlap rule](land-the-work.md#the-overlap-rule).

On 2026-11-13, the user said: "more generally, any issue that is on hold should automatically unblock any downstream
issues that are only blocked due to the "same file" rule."

Each rule of the orchestration pages leaves out a ticket on hold and its task, as if they are outside the milestone.
This covers the start of a ticket, the shared-file bullet, the link offer and the earlier-blocker offer.
[The outside-Todo find](#pick-the-tickets) does not leave out a ticket on hold. It reads each ticket on hold of the
scope and raises it, except a held issue of a set scope. [The end of an orchestrator](#the-end-of-an-orchestrator) does
not leave out a ticket on hold either.

A ticket that a ticket on hold blocks waits while the link stays, and it never stacks on the task of a ticket on hold. A
rule that names a parked task or a postponed ticket still applies, for example the bullet "If the user postpones the
parent" of the stacked-ticket rule. The report of a done milestone names each ticket on hold.

A waiting question of a ticket on hold is an open question of the orchestrator about that ticket, as
[Start](../question-pane/question-pane.md#start) says. No answer to it reached the orchestrator. Before the report of a
done milestone, the orchestrator moves each waiting question to a hold comment on its ticket. A hold comment starts with
`## Open question of a ticket on hold`. It gives the question and its choices word for word, as the question gave them,
and the question id. It says that the orchestrator asks the question again in its pane at the end of the hold.

At the move, the orchestrator deletes the [question file](../question-pane/question-pane.md#the-question-file) of the
question. If the delete fails, the rule of The question file for a failed delete applies.

The orchestrator posts each hold comment at once, with no approval of the user, as it posts the open-question note of
[the change-of-scope comment](../task-subagent/plan-review.md#the-change-of-scope-comment). This rule wins over the
approval of a comment in [Before a post](../shared/issues.md#before-a-post). The report of a done milestone names each
question that the orchestrator moved. It gives the question id and the link of the hold comment of each such question.
If the post of a hold comment fails, [the failure rule](../shared/limits.md#the-failure-rule) applies, and the report
names that question as still open in its question.

An answer can reach the orchestrator after the post of the hold comment. Then the orchestrator acts on the answer and
posts an answer comment at once, with no approval of the user, as for a hold comment. An answer comment starts with
`## Answer to an open question of a ticket on hold`, and it gives the answer and the link of its hold comment. A hold
comment with an answer comment no longer counts. If the post of an answer comment fails,
[the failure rule](../shared/limits.md#the-failure-rule) applies, and the ticket does not start until the post works.

Before the post of each hold comment and each answer comment, the orchestrator follows
[the self-check rule](../shared/rules.md#docs) of rules.md.

When a hold ends, a ticket with a task in flight comes back as the last paragraph of the defer rule says. A ticket with
no task starts as any other ticket. The reason for the label: a card in Todo looks like a ticket that can start.

At the end of the hold, the orchestrator reads the comments of the ticket with `gh issue view <number> --json comments`.
Only a comment of the account of the orchestrator counts, as [the open-question rule](#the-open-question-rule) says.
Before it starts any ticket after the word of the user, it asks the user, in its question pane, the question of each
hold comment with no answer comment. This ask wins over the time of the ask in the open-question rule, and other tickets
can start while the answer waits. The open-question rule stops the start of the ticket until the answer. If the read of
the comments fails, [the failure rule](../shared/limits.md#the-failure-rule) applies, and the orchestrator starts no
ticket until the read works.

At the end of the hold, each question that the orchestrator asks again gets a new question id. It also gets a new
question file, as a question that arrives.

If no orchestrator of the scope runs, the user starts one, as
[The steps of the user](../../orchestrator.md#the-steps-of-the-user) says. The label `on hold` stays on the ticket. Then
the user gives the word to end the hold to that orchestrator, on a path of the word of the user for an orchestrator, as
[Reports and questions of a session](../shared/working-with-the-user.md#reports-and-questions-of-a-session) says. At the
word, the orchestrator removes the label and asks the question of each hold comment with no answer comment, as the
paragraphs above say.

The order matters. A new orchestrator reads the label `on hold` at its start, in the outside-Todo find, a
[start duty](../../orchestrator.md#the-start-duties). It reads the hold comments only at the end of a hold. If the user
removes the label before the start, the new orchestrator sees no ended hold. It then starts the ticket and asks no
question of its hold comments.

If the label is already gone at the word of the user, the orchestrator skips its removal.

After these steps, an orchestrator of a set scope reads the board, as
[The event reads of a set scope](#the-event-reads-of-a-set-scope) says.

### The end of an orchestrator

The end of an orchestrator is the last part of its work on its scope. The end holds the rounds, the end reads, the wait,
the close of the milestone, the last report and the own close. The scope, a milestone scope and a set scope keep the
meaning of [The scope](../../orchestrator.md#the-scope).

These terms apply in this subsection:

- A live task is a task in flight of the scope that is not the parked task of a ticket on hold.
- A ready ticket is a ticket of the scope with its card in Todo, no open blocker, no label `on hold` and no live task.
- A waiting issue is an open issue of the scope with no live task that is not a ready ticket.
- The end reads are the reads after the rounds. They decide whether the orchestrator goes back to work, waits or closes.
- The own close is the close of the own tab of the orchestrator by the orchestrator.

A waiting issue has five kinds. The first three kinds are an issue whose card is not in Todo, an issue with no card and
a [ticket on hold](#a-ticket-on-hold). The other two kinds are an issue with an open blocker and a
[manual-steps issue](#pick-the-tickets). A ticket on hold and its parked task count as one waiting issue.

The end has this order. First come the rounds and the end reads. Then come the report that the close started and the
close of the GitHub milestone. Last come the last report and the own close. A wait can come after the end reads. A new
ready ticket or a live task sends the orchestrator back to its work.

The end starts at a read of the board that starts no ticket of the scope. At that read, the scope has no live task and
no ready ticket. While a gate of [the fill rule](#pick-the-tickets) holds a ready ticket back, the end does not start.
Examples are the pi gate, the ban of [A failed CI run](../task-subagent/ci-wait.md#a-failed-ci-run) and
[the hold before an install](../code/release.md#the-hold-before-an-install). A ticket on hold is not a ready ticket, so
the gate of a ticket on hold does not stop the end.

At each start of its end, the orchestrator runs a round if its transcript has new discussion or other new work since its
previous round. A new start of a ticket is one example of new work, not the only one. With no previous round in its
session, all of its session counts, so a new orchestrator after a handoff runs its rounds.

The steps of the end itself do not count as new transcript, for example the read of the board and the wait for open
issues. The orchestrator judges whether a part of its own transcript is discussion or new work, or a step of the end.
This judgment is open on purpose. Only the transcript of the orchestrator counts. The transcripts of the sessions that
it started do not count, for example a task subagent or a question session. A start of the end that runs no round sends
no second report of the rounds and no second report that the milestone is done.

The orchestrator runs the rounds of [Session-review rounds](../shared/session-review-rounds.md) first. While a question
pane of the orchestrator is open or its write subagent runs, no round of the rounds runs, as
[The gate of the rounds of an orchestrator](../question-pane/question-pane.md#the-gate-of-the-rounds-of-an-orchestrator)
says. Each finding of the rounds that needs a decision of the user is an open question of the orchestrator, as
[Terms](../question-pane/question-pane.md#terms) says. So each orchestrator, of a milestone scope or of a set scope,
opens a question pane for each such finding. It sends each proposed issue of the rounds to its planner, as the planner
bullet of [The prompt of a task subagent](#the-prompt-of-a-task-subagent) says. No orchestrator closes until each
finding of its rounds is handled, as [Session-review rounds](../shared/session-review-rounds.md) defines a handled
finding.

The orchestrator starts the end reads only after the result of each planner subagent of the rounds. A question in such a
result is an open question of the orchestrator, as [The result](../planner-subagent/planner-subagent.md#the-result)
says.

The end reads read these facts again:

- For a milestone scope, the title, the state and the description of the milestone, with the read of
  [Milestones](../shared/issues.md#milestones). The description holds the hold record of
  [A milestone hold](../shared/working-with-the-user.md#a-milestone-hold).
- The open issues of the scope, with the column of each card, the label `on hold` and the open blockers. The reads are
  the reads of [the outside-Todo find](#pick-the-tickets) for each kind of scope.
- The tasks in flight of the scope, with `tasker task status`.

The end reads count a ticket on hold and its parked task as one waiting issue. So a ticket on hold does not stop the
start of the end or the rounds.

The orchestrator acts on the result of the end reads as this table says. The first row that holds wins.

| Result of the end reads                                                 | What the orchestrator does                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A read fails                                                            | [The failure rule](../shared/limits.md#the-failure-rule) applies. It closes nothing and reads again at its next read of the board. For a set scope, a word of the user that asks for a read of the board starts the reads again, as [A set scope has no board watch job](../../orchestrator.md#a-set-scope-has-no-board-watch-job) says. |
| A live task or a ready ticket exists                                    | A milestone scope goes back to its work. An orchestrator of a set scope reads the board, and the fill rule starts the ticket. At the next end, the rule on new transcript decides if the rounds run again.                                                                                                                               |
| A waiting issue exists                                                  | It waits, as the wait of this subsection says. The milestone and the tab stay open.                                                                                                                                                                                                                                                      |
| The milestone is held                                                   | It waits, as the held milestone of this subsection says. The milestone and the tab stay open.                                                                                                                                                                                                                                            |
| The orchestrator holds a hold before an install, or it is the installer | It waits for the end of the hold. Then it does the end reads again.                                                                                                                                                                                                                                                                      |
| No open issue of the scope is left                                      | It does the close of this subsection.                                                                                                                                                                                                                                                                                                    |

A new issue that a round, a planner subagent or another session puts in the scope is an issue of the scope. So it keeps
the orchestrator at work. For a set scope, only a word of the user adds an issue, as the first bullet of
[Pick the tickets](#pick-the-tickets) says.

A waiting issue that is an issue outside Todo gets the raise of [the outside-Todo find](#pick-the-tickets). The table of
the find gives the kind of each raise, a question or a report, and the find gives its form. The end uses the record of
the find. An issue that the find already raised with the same facts counts as raised, so the end does not raise it
again. A new raise of the end goes into the same record.

The other waiting issues get no raise of their own. An issue whose open blocker is an issue of the scope waits for that
blocker, and the end raises the blocker. The question of the bullet of a [manual-steps issue](#pick-the-tickets) is the
raise of that issue. An open question of another rule that names the issue also counts as its raise. An example is
[the earlier-blocker offer](#pick-the-tickets).

During the wait, the milestone and the own tab stay open. Each read of the board starts each ticket that can start.
After a read with no start, no live task and no ready ticket, the end starts again. For a milestone scope, the
[board watch job](../../orchestrator.md#the-board-watch-job) starts a read of the board two times each hour during the
wait. In the wait, the scope has no live task, so no ticket waits for a slot and an orchestrator of a milestone scope
keeps its job. An orchestrator of a set scope has no job in the wait. It stays idle until an event, as
[The event reads of a set scope](#the-event-reads-of-a-set-scope) says.

At the end of a hold before an install, the orchestrator does the end reads again. When the result of a planner subagent
arrives during the wait, the orchestrator also does the end reads again. The end of a milestone hold follows the
paragraph on a held milestone below.

While a ticket on hold of the scope is open, the end gives no report of a done milestone. The rules of the hold comment,
the answer comment and the moved question keep their words.

The orchestrator closes no held milestone. The hold record is the start of the description, as item 2 of
[A milestone hold](../shared/working-with-the-user.md#a-milestone-hold) says. For a held milestone, the orchestrator
tells the user one time in its own tab that it waits for the end of the hold. The milestone and the tab stay open. At
the end message of item 9 of A milestone hold, or at the word of the user to end the hold that it gets itself, the
orchestrator reads the board. After that read with no start, no live task and no ready ticket, the end starts again.

An orchestrator of a milestone scope sends the report that the close started only after end reads that find no open
issue of the scope. A ticket on hold counts as an open issue. An orchestrator of a set scope sends no such report,
because no close of a milestone follows. [The suggestion of a handoff](../shared/handoff.md#the-suggestion-of-a-handoff)
gives what this report changes for a handoff.

Each orchestrator shows the report that the close started and the report that the milestone is done as progress reports
in its own tab. Only an orchestrator of a milestone scope with the provider `claude` closes the GitHub milestone. It
does the reads and the write of [Milestones](../shared/issues.md#milestones). The start of the close is the authority
for this write, as [The start and the authority](milestone-close.md#the-start-and-the-authority) says. The orchestrator
asks the user no question and opens no question pane for the close. If the write or the read after it fails,
[the failure rule](../shared/limits.md#the-failure-rule) applies, and the orchestrator keeps its role and does no own
close. At its next read of the board, it reads the milestone again and goes on from that state.

After the close, the orchestrator of a milestone scope sends the report that the milestone is done. The report is a
progress report in its own tab. It also gives the URL of the milestone and the result of the last read of the milestone.
The orchestrator sends this report before the own close. The tab can close before Claude Code writes a reply of the
orchestrator. So a reply after the close call can be lost.

Before the report, the orchestrator runs the environment and agent-list checks of
[The own-session closure](milestone-close.md#the-own-session-closure). If both pass, the report gives the `pane_id` of
its row, and otherwise it says that it gives no pane id.

An orchestrator of a set scope closes no milestone. Its last report is a progress report in its own tab, as
[Reports and questions of a session](../shared/working-with-the-user.md#reports-and-questions-of-a-session) gives a
progress report. That report names each issue of the set and its closed state.

After its last report, the orchestrator with the provider `claude` closes its own tab. It asks the user no question and
waits for no approval. For a milestone scope, the start of the close is the authority for the own close. For a set
scope, the end reads that find no open issue of the set are the authority.

The own close has these steps:

1. The orchestrator closes its own question pane, if one is open, as
   [Close and continue](../question-pane/question-pane.md#close-and-continue) says. The pane splits from the pane of the
   orchestrator, so it is in the tab of the orchestrator.
2. The orchestrator waits until no subagent of it runs and no hold before an install holds it.
3. The orchestrator runs the checks of [The own-session closure](milestone-close.md#the-own-session-closure). These
   cover `HERDR_TAB_ID`, `HERDR_PANE_ID`, the row of its own name and the count of the panes of its tab.
4. The orchestrator runs `herdr tab close <tab id>` as its last tool call.

If a check or a command fails, the orchestrator closes nothing. It tells the user in its own tab, with the command and
its output. The user then closes the tab, and the milestone keeps its state.

A pi orchestrator runs the rounds, the end reads and the wait of this subsection. It does no own close, because no one
tested the closure of a pi session.

A pi orchestrator of a milestone scope closes no milestone. After end reads that find no open issue, it sends the report
that the close started and the report that the milestone is done. Then the user closes its tab.

A pi orchestrator of a set scope sends no report that the close started and no report that the milestone is done. After
end reads that find no open issue of the set, it shows its last report as a progress report in its own tab. That report
names each issue of the set and its closed state. Then the user closes its tab.

## The prompt of a task subagent

The orchestrator writes the prompt of each task subagent.

The words of the prompt stand in template files. [`task.md`](../../../prompt-templates/subagents/task.md) is for a whole
ticket, [`task-command.md`](../../../prompt-templates/subagents/task-command.md) is for one task change, and
[`task-restart.md`](../../../prompt-templates/subagents/task-restart.md) is for a second session. At the start of each
task subagent, the orchestrator reads the file as [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule) says, at
that step only. For `task.md` and `task-restart.md`, it JSON-encodes each field value before it joins prompt lines. It
joins those lines with one space, then applies shell quoting to the joined prompt when it sends the prompt through
herdr. A missing optional field is JSON `null`. A list of paths, keys, names or links is one string with one item on
each line. The worktree path comes from `session_name`. It fills each template before it combines the filled templates.
For a second session, the prompt is the filled `task.md` and then the filled `task-restart.md`. It fills
`task-command.md` as prose because that template has no structured fields.

A Codex orchestrator starts each task subagent with the native subagent tools of its own session. It does not start a
ticket driver as a top-level Codex session through herdr.

The Codex orchestrator uses its native tools to send task instructions and receive task reports. It keeps the native
identifier of each task subagent with the issue key. The native tools and their exposed arguments govern Codex starts
and messages, including the naming argument. The Claude Code `Agent` and `SendMessage` argument forms below do not
define Codex tool arguments. The template files above give the prompt of a Codex task subagent too.

If a required native subagent tool is unavailable or fails, the Codex orchestrator tells the user in its own tab. It
starts no replacement ticket driver in a herdr tab. The existing ticket selection, task prompt, worktree, slot and
landing rules still apply.

- The prompt of a task subagent gives only the context of its ticket. The context is the issue key, the milestone of its
  ticket (see the fourth case of [the stop rule](../task-subagent/plan-review.md#the-stop-rule)), the milestones that
  are off limits for the task subagent, the landing order (see ["Land the work"](land-the-work.md#land-the-work)), for a
  stacked ticket, its parent (see [the stacked-ticket rule](#the-stacked-ticket-rule)), the quota slot and whether the
  task subagent has a job (see ["Quota"](quota.md#quota)), the folder of the task subagent for its files (see the folder
  bullet of ["Limits"](../shared/limits.md#limits)), the links of the change-of-scope and design-gap comments of its
  issue (see the bullet below that starts "If the account of the orchestrator"), the hints for its first refine, and the
  task worktree with its path, `../tasker-worktrees/<session name>` (see the folder bullet of
  ["Limits"](../shared/limits.md#limits)). [`task.md`](../../../prompt-templates/subagents/task.md) has one placeholder
  for each of these facts.

- The prompt never tells the task subagent to take a path from the `worktree:` line of `tasker task show`. The reason:
  that line prints the worktree of tasker, and [the own-worktree rule](../shared/limits.md#the-own-worktree-rule) bans
  each read and each run there.
- A hint of the orchestrator can resolve a conflict. Before the orchestrator gives such a hint, it compares the hint
  with the Out of scope section of the issue. If the Out of scope section excludes what the hint asks for, the
  orchestrator does not give the hint. Then the task subagent reports the conflict under the fifth case of
  [the stop rule](../task-subagent/plan-review.md#the-stop-rule), and the user decides.
- The prompt names the source of each fact that it gives. The source is the issue body, a comment with its link, or the
  code.

  A hint can give a fact with a file of the repo as its source. Before the orchestrator sends the prompt, it reads that
  fact in the base of the ticket:

  - For a plain ticket, the base ref is `origin/<base branch>`, read after `git -C <local clone> fetch origin`.
    `<base branch>` is the [base hint](../code/workspaces.md#the-resolve) of the issue, else `defaultBaseBranch` of the
    repo. The orchestrator does not use the learned default, because that value is a row of the database, and the
    orchestrator does not read the database.
  - For a stacked ticket, the base ref is `tasker/<parent branch>`, read after `git -C <local clone> fetch tasker`. A
    ticket with a parent in its prompt is stacked, as [the stacked-ticket rule](#the-stacked-ticket-rule) says.
    `<parent branch>` is the `branch:` line of `tasker task show <parent issue>`.
  - Right after the fetch, the orchestrator reads the hash of the base ref one time with
    `git -C <local clone> rev-parse --verify <base ref>`. Each later command of this step uses that hash, as
    [the shared-clone rule](../shared/limits.md#the-shared-clone-rule) says.
  - If the hint names a file, the orchestrator reads the file with `git -C <local clone> show <hash>:<path>` and finds
    the fact in it.
  - If the hint names no file, the orchestrator searches the tree with
    `git -C <local clone> grep -n -w -F -e '<name>' <hash>`, and reads each hit.

  If the base does not hold the fact, the prompt drops the fact, or it names the ticket that adds the fact. That ticket
  is this ticket, or a ticket in flight by its issue key. A missing file is such a case. `git show` then exits with 128
  and prints one of the two texts of [the doc-read rule](../shared/doc-reads.md#the-doc-read-rule), and that is an
  answer, not a failure. The error text decides the answer, not the exit code. Another error of `git show` also exits
  with 128, and that error is a failure. The two texts are an answer because the read of the hash in the step before
  already found the commit. A search with no hit is such a case too: `git grep` exits with 1. If the fetch or the read
  of the hash fails, or a command fails in another way, [the failure rule](../shared/limits.md#the-failure-rule)
  applies. Then the prompt drops the fact.

- If the account of the orchestrator posted comments on the issue of the task subagent that start with
  `## Change of scope` or `## Design gap`, the prompt links each one. If the issue has no such comment, `comment_links`
  is null. The reason: [the issue check](../task-subagent/plan-review.md#the-issue-check) counts such a comment of the
  account of the orchestrator as part of the issue only when the orchestrator sends its link.
- When the orchestrator starts a task subagent, it names it after the issue key of its ticket. Codex uses the native
  tools and arguments described above. Claude Code uses the `name` argument of its `Agent` tool, for example
  `name: "codeguru42-tasker-108"`.
  - The list of the options of the Agent tool does not show `name`, but the tool accepts it. The `description` option is
    not the session name. In Claude Code, an Agent call with `name` starts the task subagent with that name. A
    SendMessage to that name reaches the task subagent. The report of the task subagent can come back from that name.
  - In Claude Code, the session name has the form `<owner>-<repo>-<number>`, for example `codeguru42-tasker-108` for
    `codeguru42/tasker#108`. Its Agent tool refuses a name that does not match `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`. The
    issue key itself does not match. An Agent call with `name: "codeguru42/tasker#143"` fails before the task subagent
    starts, with the error
    `name must start with a letter or digit and contain only letters, digits, underscores, or hyphens (max 64 chars)`.
    This error gives the same rule as the pattern. No later session tests the issue key as a name again.
  - In Claude Code, the orchestrator uses the session name for each message to the task subagent, for each resume
    message and in the prompt of each quota job. The first bullet of this section already puts the issue key in the
    prompt of the task subagent. The prompt of each quota job gives the full issue key too, so that each one can be
    matched to the task. The reason: several orchestrators run at the same time. A name such as `agent-1` or a bare
    number does not say which ticket or which repo the session belongs to. The full key is unique, so the reports, the
    messages and the jobs can be matched to the task.
  - One task subagent runs one ticket, so one name belongs to one task. If the orchestrator starts a second session for
    the same ticket, the orchestrator adds a suffix, for example `codeguru42-tasker-108-2`, and says so in the prompt of
    the new task subagent. [`task-restart.md`](../../../prompt-templates/subagents/task-restart.md) gives the words of
    that prompt. A SendMessage to a task subagent can fail with "No transcript found for agent ID". This failure can
    follow a resume of the session of the orchestrator at a `/rename`. Then the orchestrator cannot resume that task
    subagent. In that case, the orchestrator starts a second session for the ticket, with the suffix of this bullet. The
    Claude Code `SendMessage` failure described above does not define Codex message behavior. The new task subagent
    follows [the comeback rule](../task-subagent/run-one-ticket.md#the-comeback-rule). The prompt of the new task
    subagent gives the state of the task from `tasker task show <issue>`. The prompt gives the task worktree of the new
    name, as the first bullet of this section says. The comeback rule then finds the old task worktree through the
    branch-exists case of [the own-worktree rule](../shared/limits.md#the-own-worktree-rule). The orchestrator moves the
    quota jobs of the ticket, as [Delete the job](quota.md#delete-the-job) says.
  - The new task subagent of an entry of [the task list](handoff-orchestrator.md#the-task-list) is also a second session
    for the ticket. Its suffix is `-h<number>`, as
    [The start of the new orchestrator](handoff-orchestrator.md#the-start-of-the-new-orchestrator) says. The move of the
    quota jobs does not apply across a handoff, because the old jobs end with the old orchestrator. The prompt gives the
    entry, the state from `tasker task show <issue>` and each answer of the entry.
  - If a task subagent already runs with no name, the orchestrator does not restart the task subagent only to give it a
    name. The reason: a new task subagent does not have the context of the old task subagent, for example the plans that
    it read and its review loops. For a task subagent with no name, the orchestrator puts the full issue key in the text
    of each message, each resume message and each quota job prompt, in place of the session name. The orchestrator names
    each new task subagent.
- A task subagent for one task change runs one `tasker` command of a task that has no task subagent of this
  orchestrator, as [the orchestrator-command rule](../shared/tasker-commands.md#the-orchestrator-command-rule) says. Its
  prompt names the issue key, the command, and the words of the user that ask for it.
  [`task-command.md`](../../../prompt-templates/subagents/task-command.md) gives its words. The prompt also names the
  base list in `task.md` and the quota slot. The task subagent runs only that command and then gives its final report.
  It runs no step of ["Run one ticket"](../task-subagent/run-one-ticket.md#run-one-ticket). ["Quota"](quota.md#quota)
  covers it as each other task subagent. Its name follows the naming bullet above, with a suffix that no earlier session
  of the ticket used, and its prompt gives that suffix.
- Before the task subagent starts, the orchestrator makes the folder of the task subagent for its files (see the folder
  bullet of ["Limits"](../shared/limits.md#limits)). A background command of a task subagent can write into a missing
  folder and fail.
- The orchestrator writes in the prompt that the comment of step 11 of
  ["Run one ticket"](../task-subagent/run-one-ticket.md#run-one-ticket) is the only write of the task subagent on GitHub
  issues, labels and the project board (see ["Limits"](../shared/limits.md#limits)).
  [`task.md`](../../../prompt-templates/subagents/task.md) holds this statement. A strong "never run a gh write" line in
  the prompt of a task subagent can make the classifier of auto mode block the comment of step 11 (see
  [the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule)).
- The prompt tells the task subagent to run `tasker task merge` of step 9 of
  ["Run one ticket"](../task-subagent/run-one-ticket.md#run-one-ticket) in
  [the plain form](../shared/tasker-commands.md#the-plain-form-rule), with its issue key. The first bullet of this
  section limits the prompt to the context of its ticket, and this bullet wins over it.
  [`task.md`](../../../prompt-templates/subagents/task.md) gives the words of the instruction and the words that ask for
  the report after a denial. [The tool-block rule](../shared/tasker-commands.md#the-tool-block-rule) gives this report
  and the other steps after a denial.

  The reason: the classifier of auto mode can deny a call that is not in the plain form, as
  [the plain-form rule](../shared/tasker-commands.md#the-plain-form-rule) says. A report of a task subagent can call a
  denied call plain although the call had a pipe or a redirect. It can also cut the text of the denial.

- For all the rules, the prompt names the docs of "the base list". The base list is the list in
  [`prompt-templates/subagents/task.md`](../../../prompt-templates/subagents/task.md). It is the same for the task
  subagent of each milestone.

  The prompt also names each doc that the ticket changes, for example `docs/dev/planner.md`. These are:

  - Each doc that the Requirements section or the Docs section of the issue asks to change.
  - Each doc that a hint of the orchestrator for the first refine asks the ticket to change.
  - Each file under `skills/` that the Requirements section, the Docs section or a hint for the first refine asks the
    ticket to change.

  For each other doc, [the intro of `AGENTS.md`](../../../AGENTS.md) gives the rule. The reason for the base list:
  `AGENTS.md` links each doc under `docs/`, so a prompt that names the docs of `AGENTS.md` names all of them. No other
  base prompt exists.

- When the orchestrator learns a new rule for task subagents, it does not put the rule only in a prompt. It sends the
  rule to the planner, as the planner bullet of this section says. A rule that only one ticket needs can also go in the
  prompt of that ticket.
- The planner bullet: the orchestrator gives each lesson of a final report, each finding of a session review, each
  recurrence and each proposed issue only to its planner. For an orchestrator with the provider `claude`, the planner is
  a new [planner subagent](../planner-subagent/planner-subagent.md) for each item of planning work, as
  [The start](../planner-subagent/planner-subagent.md#the-start) of planner-subagent.md says. The prompt gives the
  lesson, the ticket, the date, and the doc and the section that the lesson fits. For a recurrence, it also names the
  open issue. The planner drafts and posts the issue, as
  [The review loop of a draft](../planner.md#the-review-loop-of-a-draft) of planner.md says. The orchestrator drafts and
  files no issue itself. The one exception is the issue of step 1 of
  [A failed CI run](../task-subagent/ci-wait.md#a-failed-ci-run), which the orchestrator files itself. After a failed
  start of a planner subagent, the orchestrator asks the user in its question pane, as
  [Start](../question-pane/question-pane.md#start) says. A refused Agent call is a failed start. The question gives the
  full text of the lesson, the finding, the recurrence or the proposed issue. It has two choices: a new planner subagent
  for it, or a drop. A progress report starts no step, so a lesson in a report is lost. A question keeps the lesson
  until the decision of the user.
  [The life of a planner subagent](../planner-subagent/planner-subagent.md#the-life-of-a-planner-subagent) gives the
  wait for a planner subagent. On 2026-10-17 and 2026-10-18, the user asked the Docs orchestrator to delegate each issue
  draft to the planner.

  A request of [the user](../shared/GLOSSARY.md) to draft an issue, or to change the title or the body of an issue, is a
  proposed issue of this bullet. [The orchestrator](../../orchestrator.md) gives it to its planner with no question to
  the user, and [tells the user](../shared/working-with-the-user.md#reports-and-questions-of-a-session) that it did. The
  prompt gives the words of the user and the date, and [the ticket](../../orchestrator.md) when one exists. The reason:
  an issue that the orchestrator drafts and posts with no review loop can hold many defects.

- The source bullet: a message of the planner bullet, and the prompt of a planner subagent, names the source of each
  fact of the message or the prompt. Examples of a source are the final report, a comment, a command and its output, a
  doc, or the words of the user. The message or the prompt marks each cause or claim that nobody measured as not
  measured. A claim of a final report with no command and no read is such a claim. The reason: a claim that nobody
  measured can reach the planner as a fact. A guess can then go into a tracked doc as a fact.

### The start of a task subagent

An orchestrator with the provider `claude` does these steps at each start of a task subagent with its `Agent` tool:

1. Run `tasker show-config --repo <key>` for the repo of the ticket, and read the entry
   `sessions.orchestrator.subagents.task`. See [`sessions`](../../config.md#sessions).
2. If the read fails, follow [the failure rule](../shared/limits.md#the-failure-rule). Then pass no `model` and no
   `effort`, and go on with the start.
3. If the read works and gives no entry, do not start the subagent. Name the missing path
   `repos.<key>.sessions.orchestrator.subagents.task`. This is a failed start. Follow
   [the failure rule](../shared/limits.md#the-failure-rule).
4. If the read gives an entry, pass the `effort` of the entry. Pass the `model` that
   [The model of the start](../planner-subagent/planner-subagent.md#the-model-of-the-start) gives for the `model` of the
   entry. If the map gives no model, pass no `model`.
5. Pass the subagent type `general-purpose`, as the planner subagent start does. Never pass the type `fork`, and never
   leave out the type.

These steps read the entry `task`. [The overrides of a start](../../sessions.md#the-overrides-of-a-start) win over the
entry, also after a failed read. After a handoff, the stored entry `task` wins over the configuration, as
[The overrides of a start](../../sessions.md#the-overrides-of-a-start) says.

A fork gets the context of the orchestrator, and the prompt of a task subagent gives only the context of its ticket. The
tool schema of the `Agent` tool says that a fork ignores `model` and `effort`.

A task subagent writes files. The list of the subagent types leaves `Edit` and `Write` out of the tools of `Explore` and
`Plan`. These statements about the tool schema and the list are not measures of a start.

The steps cover each start of a task subagent. This includes a task subagent for a whole ticket and a task subagent for
one task change. It also includes a second session for the same ticket, with a suffix.

The model and the effort go in the parameters `model` and `effort` of the `Agent` call. They do not go in the text of
the prompt or in a template of the prompt.

A failed read and a model that the map does not name each still start the task subagent. A missing entry is a failed
start, and [the failure rule](../shared/limits.md#the-failure-rule) applies.

The time of the read:

- Not started: the orchestrator reads the entry right before the start.
- Running: the orchestrator reads the entry only at a start. So a later change of the entry does not reach a running
  task subagent.
- Ended and started again by a message: the orchestrator reads no entry at a message, and the message gives no model and
  no effort. No one measured which model and effort the task subagent then runs on. Only a new start reads the entry
  again.
