---
name: glossary
description: Load this document when you need a term that tasker sessions use.
---

# Glossary

This page gives the terms that the sessions of this repo use. [docs/sessions.md](../../sessions.md) keeps the terms that
name the sessions of a slug.

## Language

**Issue planner**: The planner that receives a pane item and handles it through the issue-planning rules. The
orchestrator uses its planner subagent. The M32 ticket planning session is the issue planner for the outside proposals
of a spec planner. It gives milestone tickets and pane proposals to planner subagents. A ticket planner with no
milestone gives its tickets and its pane proposals to planner subagents.

**Pane owner**: The session that starts and owns a question pane. It is an orchestrator, the spec planner, the M32
ticket planning session or a ticket planner with no milestone.
[Question panes](../question-pane/question-pane.md#a-question-pane) gives the shared rules.
[The pane owner role index](../../pane-owner.md) gives the shared rules of the pane owners that it names. No part of the
own name of a session names the pane owner role. A pane owner with a role keeps the role of its own name.

**Pane proposal**: An item of a question pane or of a review that goes to a planner. It is a doc proposal, a request, an
accepted proposal or recurrence, or an open finding of the final report. An approved review finding of the ticket
planning session is also a pane proposal. See [Pane proposal files](pane-proposals.md).

**Pane proposal file**: The file that a pane owner writes for one pane proposal under the data root. Each new file has
the field `File kind: pane proposal`. A planner takes the file. See [Pane proposal files](pane-proposals.md).

**Work record**: A file of a queue `proposals/` that is no pane proposal file. Examples are the file of a milestone
ticket, the file of a lesson and the work record of an outside proposal. Each new file has the field
`File kind: work record`. See [The kind of a file](pane-proposals.md#the-kind-of-a-file).

**Outside proposal**: A pane proposal of a spec planner that does not belong to its current spec. The ticket planning
session takes its file. See [The outside proposals](pane-proposals.md#the-outside-proposals).

**Ticket planning session**: The M32 planner session that plans one milestone from an approved spec.
[`tasker ticket-planner start`](../../../skills/tasker/references/ticket-planner.md) starts the first session of a
milestone, as [The start of a herdr session](../../sessions.md#the-start-of-a-herdr-session) says. After a forced end,
it starts a new run. With `--handoff`, it starts the new session in a handoff. Without an initial name, it starts a
ticket planner with no milestone, which is no ticket planning session.
[The ticket planner with no milestone](../planner.md#the-ticket-planner-with-no-milestone) gives its rules. A ticket
planning session owns a question pane and delegates tickets, pane proposals and review findings to planner subagents.

**Covered role**: A role whose session makes each report in its own tab with a report command of tasker. See
[A report of a covered role](working-with-the-user.md#a-report-of-a-covered-role).

**Decision artifact**: A saved record of a decision of the user on a planner question.

**Follow up spec planner**: Each spec planner of a milestone after spec planner 1. There is one exception. If no ticket
planner started for the milestone, the next spec planner is no follow up spec planner. It does the steps of spec
planner 1. A ticket planner with a forced end does not count as started.

**Grilling session**: A spec planner or a session that the user asks to grill a plan. It follows
[A grilling session](working-with-the-user.md#a-grilling-session). It is not the orchestrator's
[question session](../question-pane/question-pane.md#the-question-session).

**Issue-draft subagent**: A subagent that writes one draft of an issue, or one draft of a comment of a planner subagent.
It follows [issue-subagents.md](../issue-subagents.md), [issue-draft.md](../issue-draft.md) and the shared rules in
[issue-text.md](../issue-text.md). A [planner subagent](../planner-subagent/planner-subagent.md), a planner session of
the kind `claude` and the main session of an ad hoc draft start it.

**Issue-post subagent**: A subagent that posts one approved issue or comment on GitHub. The M32 ticket planning session
does not start it for its work. Its planner subagents start it. The same holds for a ticket planner with no milestone.
For a recurrence comment, it also applies the priority rule under [A recurrence](issues.md#a-recurrence), as the user
decided on 2026-11-30. It also closes an issue with a comment in
[The close of a dropped ticket](../issue-post.md#the-close-of-a-dropped-ticket). It follows
[issue-subagents.md](../issue-subagents.md) and [issue-post.md](../issue-post.md). A
[planner subagent](../planner-subagent/planner-subagent.md) or a planner session of the kind `claude` starts it. A
session with no role uses its separate ad hoc post subagent for a recurrence comment.

**Issue-review subagent**: A subagent that reviews one draft of an issue, or one draft of a comment of a planner
subagent. The M32 ticket planning session does not start it for its work. The same holds for a ticket planner with no
milestone. The subagent follows [issue-subagents.md](../issue-subagents.md), [issue-review.md](../issue-review.md) and
the shared rules in [issue-text.md](../issue-text.md). A [planner subagent](../planner-subagent/planner-subagent.md), a
planner session of the kind `claude` and the main session of an ad hoc draft start it.

**Item of planning work**: One unit of work for a planner. It is one lesson, one measured fact, one finding, one
recurrence, or one proposed issue (also a change of the title or the body of an issue). It is also one relay, request,
open finding or accepted proposal of a question pane, or the answers of
[A draft that needs the user](../planner-subagent/planner-subagent.md#a-draft-that-needs-the-user). An orchestrator of
the kind `claude` starts one [planner subagent](../planner-subagent/planner-subagent.md) for each item of planning work.
The M32 ticket planning session starts a fresh planner subagent for each ticket and each pane item. A ticket planner
with no milestone does the same.

**Milestone planner**: A kind of the [ticket planner](../planner.md#the-ticket-planner). It plans the tickets of one
milestone from an approved spec. Its start command is `tasker ticket-planner start <initial name>`.

<a id="milestone-slug"></a>

**Milestone slug**: The path slug of the full name of a milestone, in lower case. For example, `M32 — Initial Planner`
gives `m32-initial-planner`. The source of the name depends on the role. For the spec planner and the ticket planner, it
is the initial name of the planned work. A ticket planner with no milestone has a name slug in its place, as the entry
[Slug](#slug) says. For the orchestrator folder of a milestone scope, it is the title of the milestone. The milestone
slug is not the slug of a milestone, for example `m32`, which the entry [Slug](#slug) gives.

**Orchestrator**: A top-level session that runs one scope. It picks tickets and starts task subagents.

**Orchestrator folder**: The folder `<data root>/<repo slug>/<folder name>/orchestrator/` of one orchestrator, with the
folders `questions/`, `proposals/` and `handoffs/`, and the folder `drafts/`. The orchestrator writes in all of them. It
also holds the state file `proposal-states.md`, and only the orchestrator writes that file. `tasker orchestrator start`
also makes `decisions/`, `writer/` and the question state file `questions/question-states.md` there. Its planner
subagents and their issue-draft and issue-post subagents write only in `drafts/`.
[The orchestrator folder](limits.md#the-orchestrator-folder) gives its rules.

**Own name**: The name of a session. For every spec planner start, the start prompt gives the repo key and milestone
slug, and identifies the role as `spec-planner`. After a `planner` request, use `spec-planner-<milestone_slug>` as the
own name in spec planner role rules, regardless of the current session name. For a launched session whose name starts
with `spec-planner-`, the role is `spec-planner`, and the rest is the [Milestone slug](#milestone-slug). For a session
whose name starts with `ticket-planner-`, the role is `ticket-planner`, and the rest is the milestone slug. This
milestone slug differs from the [Slug](#slug) of an orchestrator or milestone. For a named ticket planner with no
milestone, the rest is its name slug, as the entry [Slug](#slug) defines it. Before `tasker ticket-planner name`, its
own name is `ticket-planner-set-<id>`. The rest `set-<id>` is no slug. So this session has no slug before that command.
For other names, the role is the part before the first `-`, and the rest is the slug. For example,
`spec-planner-m32-initial-planner` has role `spec-planner` and milestone slug `m32-initial-planner`.
`ticket-planner-m32-initial-planner` has role `ticket-planner` and the same milestone slug. `orchestrator-docs-fix` has
role `orchestrator` and slug `docs-fix`.

**Peer**: Each other orchestrator of an orchestrator: each session whose name starts with `orchestrator-`, except the
own session.

**Peer message**: A message with `SendMessage` from an orchestrator to a peer.
[The kinds of peer message](../../orchestrator.md#the-kinds-of-peer-message) give six kinds and a seventh kind, the
request of the request rule.

**Placeholder**: A name in double braces, for example `{{ISSUE_TEXT}}`, in the body of a prompt template. The code fills
it with a value. [prompt-templates.md](../code/prompt-templates.md) gives the form.

**Planner subagent**: A subagent that handles one item of planning work. It starts the issue-draft, issue-review and
issue-post subagents as its work needs, and it returns one result. Only an orchestrator of the kind `claude` starts it
with the Agent tool. The M32 ticket planning session uses the configured planner-subagent start path for each ticket and
each pane proposal. A ticket planner with no milestone does the same.
[planner-subagent/planner-subagent.md](../planner-subagent/planner-subagent.md) gives its rules.

**Prompt template**: A file `prompt-templates/<family>/<name>.md` with front matter and a body. The body is the words of
one prompt or of one report of a session. [prompt-templates.md](../code/prompt-templates.md) gives the rules.

**Question queue**: The ordered set of planner questions that wait for the user.

**Question session**: The configured-kind session in a
[question pane](../question-pane/question-pane.md#a-question-pane). It has no role and no slug, although its name starts
with `question-`.

**Role code**: The short form of a role in a name or a number. It is `sp` for the spec planner, `tp` for the ticket
planning session or `or` for the orchestrator. The [question id](../question-pane/question-pane.md#terms) holds it.

**Scope**: The issues that one orchestrator is responsible for, one milestone or a set of issues that the user names.
[The start of an orchestrator](../../orchestrator.md#the-start-of-an-orchestrator) gives the kinds of a scope. For the
posted tickets of a ticket planner with no milestone, the yes of the user to the ticket list names the set. _Avoid_:
Group, batch

**Spec planner**: The session that builds a milestone spec with the user. It follows
[The spec planner's questions](working-with-the-user.md#the-spec-planners-questions). It is not the orchestrator's
[question session](../question-pane/question-pane.md#the-question-session).

**Session ref**: The id in brackets after the name of a session in the output of `ListAgents`, for example `[bc2d80]`.
After a handoff of the session, its session ref is stale.

<a id="slug"></a>

**Slug**: The slug of an orchestrator is the slug of its scope, as
[The start of an orchestrator](../../orchestrator.md#the-start-of-an-orchestrator) says. The slug of a milestone is the
first word of the milestone title in lowercase. For example, the slug of the milestone M9 is `m9`. The slug of a set
scope is its name slug, for example `docs-fix` for `Docs fix`. The name slug is the initial name by the rule of the
milestone slug. `planner-<slug>` uses the slug of a milestone. The slug is not the path slug or the title slug of the
code, for example in `src/issue-key/path-slug.ts` and `src/vcs/git/worktree.ts`.

**Socket address**: The `uds:` value in the `from` field of a message from a session, for example
`uds:/run/user/30033/cc-socks/2406691.sock`. After a handoff of the session, its socket address is stale.

**Task subagent**: A subagent that the orchestrator starts for one ticket, or for one task change of a task, with the
[native subagent tools](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent) of its session. _Avoid_:
Agent

**Tasker artifact**: A file in the data root, the value `dataRoot` of the configuration. A file of a scratch folder
outside the data root is no tasker artifact. [The artifact rule](limits.md#the-artifact-rule) says that no session
deletes a tasker artifact.

**Ticket planner**: The role `ticket-planner`. It turns an approved spec or one request of the user into tickets on
GitHub. It has two kinds, the milestone planner and the ticket set planner. The command
`tasker ticket-planner start <initial name>` starts a milestone planner. The command `tasker ticket-planner start`
starts a ticket set planner. The command `tasker ticket-planner end <name>` ends both kinds.
[The ticket planner](../planner.md#the-ticket-planner) gives its rules.

**Ticket set planner**: A kind of the [ticket planner](../planner.md#the-ticket-planner). It has no milestone and works
out one request of the user. Its start command is `tasker ticket-planner start`.
[Its section](../planner.md#the-ticket-planner-with-no-milestone) gives the rules that hold only for it.

**User**: The person who works with the sessions.
