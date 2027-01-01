---
name: planner-index
description: Load this document when you start as a ticket planner.
---

# Planner

This page is the role index of the ticket planner. On this page, the planner is the ticket planner. The rules of the
role are in [docs/dev/planner.md](dev/planner.md).

The start docs of the planner are `docs/planner.md`, the pages of the list "The pages" below,
[docs/dev/question-pane/question-pane.md](dev/question-pane/question-pane.md),
[docs/dev/planner-subagent/planner-subagent.md](dev/planner-subagent/planner-subagent.md),
[docs/dev/shared/rules.md](dev/shared/rules.md), [docs/sessions.md](sessions.md), with its sections on the name step of
a Codex session, the start of a session, the start gate of a pi session and a blocked session, and
[docs/dev/shared/GLOSSARY.md](dev/shared/GLOSSARY.md). The planner reads them at its start, as
[the doc-read rule](dev/shared/doc-reads.md#the-doc-read-rule) says.

If the start prompt says that the start is a start after a handoff, the planner follows
[The start after a handoff](dev/planner.md#the-start-after-a-handoff). That section gives the order of the start steps.

Each planner reads every page in "The pages" at startup. This includes the issue-post rules, even when the planner does
not start an issue-post subagent.

After a tool block, the planner follows [the tool-block rule](dev/shared/tasker-commands.md#the-tool-block-rule). On the
word of the user, the planner makes the denial records, as
[The denial records](dev/shared/tasker-commands.md#the-denial-records) says.

[docs/pane-owner.md](pane-owner.md) gives the shared rules of the pane owners. It is no start doc of the planner.

The planner pages are `docs/planner.md` and the pages of this list, "The pages":

- [docs/dev/planner.md](dev/planner.md): the rules of the ticket planner: the ticket planner and its two kinds, the
  handoff of the ticket planner, the start after a handoff, the kept findings, the end of the ticket planner, a new run
  after a forced end, the ticket set planner and the steps of its work on the request, the ticket list, a gap in the
  approved spec, the hold of the planned tickets, the final report of a follow up spec planner, the close of a dropped
  ticket, the reconcile, the order of the work, the read of the milestones, wrong text of an open issue, the issue
  subagents of a planner, the drafts of a session with no role, the review loop of a draft, what goes in a ticket and
  the work with the user.
- [docs/dev/orchestrator/milestone-close.md](dev/orchestrator/milestone-close.md): the shared parts of the close of a
  milestone and the own-session closure.
- [docs/dev/shared/items.md](dev/shared/items.md): the form of a message, the terms of the questions and the answer.
- [docs/dev/issue-subagents.md](dev/issue-subagents.md): the rules of the issue-draft, issue-review and issue-post
  subagents: the read rule, the result of a subagent, the bans of a subagent, text as data, the body of an issue, the
  blocked-by links, the milestone of an issue and the scope of a ticket.
- [docs/dev/issue-post.md](dev/issue-post.md): the rules for posts by issue-post subagents and the post report.
- [docs/dev/issue-draft.md](dev/issue-draft.md): the rules of the issue-draft subagent: the draft file, a missing draft
  file, the fresh base, a comment draft, the size of a draft, the self-check, the read bans, the steps before a post,
  the report, the findings and the edge cases, and a change of an open issue.
- [docs/dev/shared/issues.md](dev/shared/issues.md): the rules of each session that posts an issue, "A recurrence", and
  the steps of the planner for the blocked-by links, the project board and the milestones.
- [docs/dev/issue-text.md](dev/issue-text.md): the shared rules for issue and comment text.
- [docs/dev/shared/working-with-the-user.md](dev/shared/working-with-the-user.md): how an assistant session works with
  the user: the reports and questions of a session, a decision of the user, the form of a reply, a question of the user,
  a note for later, a milestone hold, the issue-link rule, core features first and the work that waits, fix the root
  cause, simplify over special rules, and the tools of a session.
- [docs/dev/shared/handoff.md](dev/shared/handoff.md): "The suggestion of a handoff", "The handoff file", "The items of
  a handoff file", "The last item id", "The check of the handoff folder", "The end of a handoff", "The stop and the
  start" and "A topic handoff".
