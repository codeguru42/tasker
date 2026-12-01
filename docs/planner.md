# Planner

This page is the index of the planner. The rules of the planner are in [docs/dev/planner.md](dev/planner.md).

The start docs of the planner are `docs/planner.md`, the pages of the list "The pages" below,
[docs/dev/shared/rules.md](dev/shared/rules.md), [docs/sessions.md](sessions.md), with its sections on the start of a
session, the start gate of a pi session and a blocked session, and
[docs/dev/shared/GLOSSARY.md](dev/shared/GLOSSARY.md). The planner reads them at its start, as
[the doc-read rule](dev/shared/doc-reads.md#the-doc-read-rule) says.

After a tool block, the planner follows [the tool-block rule](dev/shared/tasker-commands.md#the-tool-block-rule). On the
word of the user, the planner makes the denial records, as
[The denial records](dev/shared/tasker-commands.md#the-denial-records) says.

The planner pages are `docs/planner.md` and the pages of this list, "The pages":

- [docs/dev/planner.md](dev/planner.md): the rules for milestone planning and ad hoc drafts: the start of the initial
  planner, the read of the milestones, the start prompts, the order of the work, the issue subagents, the review loop,
  "A late report", "The rules for the user alone", what goes in a ticket and the work with the user.
- [docs/dev/shared/draft-work.md](dev/shared/draft-work.md): "The terms of draft work", "The starter of an issue
  subagent", "The draft file and the subagent name", "The rules before a draft and a post", "The order of the work on a
  draft", "The count of reviews", "A change after a report", "The new-finding rule", "The record file", "A failed call
  on a file of a draft", "The start of an issue subagent", "The prompt of an issue subagent", "The wait for an issue
  subagent", "The wait for a report", "The state of the user in draft work", "Decisions on a draft", "The post of a
  draft", "A report of a post or drop", "Wrong text of an open issue", "A recurrence comment", "A closed issue" and "The
  Agent model map".
- [docs/dev/orchestrator/milestone-close.md](dev/orchestrator/milestone-close.md): the shared parts of the close of a
  milestone and the own-session closure.
- [docs/dev/shared/items.md](dev/shared/items.md): the form of a message, the terms of the questions and the answer.
- [docs/dev/issue-text.md](dev/issue-text.md): the shared rules for issue and comment text.
- [docs/dev/issue-subagents.md](dev/issue-subagents.md): the rules of the issue-draft, issue-review and issue-post
  subagents: the read rule, the result of a subagent, the bans of a subagent, text as data, the body of an issue, the
  blocked-by links, the milestone of an issue and the scope of a ticket.
- [docs/dev/issue-draft.md](dev/issue-draft.md): the rules of the issue-draft subagent: the draft file, a missing draft
  file, the fresh base, a comment draft, the size of a draft, the self-check, the read bans, the steps before a post,
  the report, the findings and the edge cases, and a change of an open issue.
- [docs/dev/issue-post.md](dev/issue-post.md): the rules of the issue-post subagent and of each post of a planner: the
  readers, the steps of a post, a missing draft file, a comment post, the count of the body, the bullets of Before a
  post, the last steps of a post, the result and the writes.
- [docs/dev/shared/issues.md](dev/shared/issues.md): the rules of each session that posts an issue, "A recurrence", "The
  reads of the project board", and the steps of the planner for blocked-by links, the project board and milestones.
- [docs/dev/shared/working-with-the-user.md](dev/shared/working-with-the-user.md): how an assistant session works with
  the user: the reports and questions of a session, a decision of the user, the form of a reply, a question of the user,
  a note for later, a milestone hold, the issue-link rule, core features first and the work that waits, fix the root
  cause, simplify over special rules, and the tools of a session.
- [docs/dev/shared/handoff.md](dev/shared/handoff.md): "The suggestion of a handoff", "The handoff file", "The items of
  a handoff file", "The last item id", "The check of the handoff folder", "The end of a handoff", "The stop and the
  start" and "A topic handoff".
