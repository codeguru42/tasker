---
name: issues
description: Load this document when you read or change issues.
---

# Filing issues

This page gives the steps and the GitHub facts to file issues, blocked-by links and milestones on GitHub. Each session
that writes an issue title, issue body or comment reads and follows the shared rules in
[issue-text.md](../issue-text.md). This covers new issues, edits to open issues and comments, including recurrence
comments. [Before a post](#before-a-post) covers each session that posts an issue, except where a sentence names the
planner. [A recurrence](#a-recurrence) covers each session. The rest of the page is for the planner, but
[The blocked-by links](#the-blocked-by-links) also serves each session that decides links before a post. An
[issue-post subagent](GLOSSARY.md) also reads [The blocked-by links](#the-blocked-by-links) and
[The project board](#the-project-board), as [issue-post.md](../issue-post.md) says. [planner.md](../planner.md) defines
the terms "planner" and "blocked-by link", and [docs/dev/shared/GLOSSARY.md](GLOSSARY.md) defines the term "user".
[issue-subagents.md](../issue-subagents.md) holds the rules for what an issue says and where it goes. A session that is
not a planner reads the parts of issue-subagents.md that this section sends it to. This page holds only how to do it on
GitHub.

## Before a post

- Each session that posts an issue, or changes the title or the body of an open issue, drafts the text first. The
  session shows the draft to the [user](GLOSSARY.md) who works with that session. A request of the user such as "file an
  issue" or "draft a ticket" gets a draft first. For a change to an open issue, the draft shows the changed text. The
  session posts only after the user approves that draft, for example with "file it" or "post it".

  Each planner posts a reviewed draft with no approval of the user, as
  [The review loop of a draft](../planner.md#the-review-loop-of-a-draft) of planner.md says. Approval still covers a
  comment and a draft that runs no review loop of that section. For a planner draft that waits for a decision of the
  user, [The escape hatch](../planner.md#the-escape-hatch) of planner.md says what the answer does. The planner also
  makes sure of the kinds of GitHub objects to make, as [The order of the work](../planner.md#the-order-of-the-work) of
  planner.md says.

- If you post an issue and are not a planner, read another rule in
  [The body of an issue](../issue-subagents.md#the-body-of-an-issue). This is the bullet that starts: "Before the post,
  the session that drafts the issue searches the tracked Markdown files". Follow that bullet, including its return path
  when the search finds a needed Docs change missing from the draft.

- For a change of the title or the body of an open issue, the session reads both at the start of the draft. The draft
  starts from that read, not from an older draft file. The same read gives the start hash, the output of `sha256sum`
  over the JSON of the read. An example of such a read is
  `json=$(gh issue view <number> --json title,body) && printf '%s\n' "$json" | sha256sum && printf '%s\n' "$json" | jq -r '.title, .body'`.
  If the read fails, the session does not start the draft, and it tells the user.
  [The reads before the write](#the-reads-before-the-write) compares the start hash with a new hash of the issue right
  before the write.

  Other sessions can change an open issue after a post, and a post of an older text undoes their change. On 2026-11-04,
  the body of #766 changed about 15 minutes after its post, while the draft file of the planner still held the older
  paragraph.

- Right before each post, the session that posts the issue searches all the issues of the repo, open and closed, by
  title and by body, for the same change. Other sessions file issues at the same time, so the list changes between two
  turns. An example search is `gh issue list --state all --search "<words> in:title,body" --limit 1000`. The session
  runs the search in its own command and reads the result. Then the session posts the issue in a later command. A search
  and a post in one command post the issue before the session sees a match. For example, on 2026-10-18, orchestrator-m13
  ran the search and `gh issue create` in one command and posted #307. The search had found #285, which already covered
  one item of #307. A later edit of both issues moved the item.
- The session makes the body file in its own step with the Write tool or a separate call whose target is an absolute
  path. The body file is the draft file with its title line and the blank line after it taken out. Then the session runs
  `gh issue create -R <repo> --title '<literal title>' --body-file <absolute path of the body file> --milestone '<milestone>'`
  alone in a [plain call](#the-reads-before-the-write). Add `--label '<label>'` in the same call when the issue needs a
  label. The title is the title text, not a command that reads it. Write each single quote of the title as `'\''`, as
  [The reads before the write](#the-reads-before-the-write) says.

  On 2026-11-12, auto mode denied two compound `gh issue create` calls. A compound call needs an allow rule for each
  part, and a redirect gets its own check.

- If an issue already covers the change, the session that posts the issue offers the user an extension of that issue
  (its body or its links) instead of a new issue. That session tells the user what each draft has that the other one
  does not have. For a match of a planner, [The post of a draft](../planner.md#the-post-of-a-draft) of planner.md gives
  the steps.
- Each session that posts an issue and is not a planner decides the blocked-by links of its draft. The session finds the
  open issues and tasks in flight that edit the same files as the draft. It also finds the issues that the draft needs.
  It uses [The blocked-by links](../issue-subagents.md#the-blocked-by-links). A session with no role is an ad hoc
  planner for a draft of its issue subagents.

  A session that is not a planner shows the result with the draft: each link and its reason, or "no links" and the
  reason. It names each file of the check. After the post, it adds each approved link under
  [The blocked-by links](#the-blocked-by-links) and [The reads before the write](#the-reads-before-the-write).

  For a draft of its issue subagents, the ad hoc planner gives the links in the report of the issue-draft subagent to
  the subagent that posts the draft, with no approval of the user. It gives each link and its reason in the report of
  [The post of a draft](../planner.md#the-post-of-a-draft).

- The text of each post follows the simple-english bullet of [Docs](rules.md#docs) of rules.md.
  [The self-check rule](rules.md#docs) of that bullet covers each post of this page and each draft that a session shows
  to the user. Examples are an issue, a comment, a recurrence comment, the write of a milestone description and the text
  of a project field. An issue-draft subagent runs the self-check over its draft file before its report, as
  [The self-check](../issue-draft.md#the-self-check) of issue-draft.md says.
- For the priority of an issue, see [The body of an issue](../issue-subagents.md#the-body-of-an-issue) of
  issue-subagents.md and [The project board](#the-project-board).
- Right after each post of the body of an issue, the session compares the posted body with the body of its draft file.
  The body of a draft file is the file with its title line and the blank line after it taken out. An example of the
  compare is `diff <(gh issue view <number> --json body -q .body) <body of the draft>`. The compare ignores blank lines
  at the end, because the read adds one.

  A difference is a failed post. The session then follows [The reads before the write](#the-reads-before-the-write) and
  runs `gh issue edit <number> -R <repo> --body-file <absolute path of the body file>` alone in a plain call. It
  compares again. If the read fails, or the second compare also fails, the session stops and tells the user. On
  2026-10-26, a script left an old second design after the Docs section of #604, and only a subagent that reviewed the
  draft saw it.

### The reads before the write

This rule covers each session that adds a blocked-by link to an issue, or changes the title or the body of an issue. The
session runs each read in its own Bash call before the write. The session reads each output itself. No shell test, `if`
or `$(...)` decides the write.

1. Run `tasker task status` in its own call.
2. Read the issue state in its own call, for example with `gh issue view <number> --json state -q .state`.
3. For a title or body change, read the hash in its own call. The read can use
   `json=$(gh issue view <number> --json title,body) && printf '%s\n' "$json" | sha256sum` because it writes nothing.
4. After the last read, run the write alone in a plain call.

Run no other step between the last read and the write. Run no other write between the reads and the write. A plain call
is one Bash call that holds one command. It has no `cd`, no `;`, no `&&`, no `||`, no pipe, no `if`, no redirect and no
`$(...)`.

For a link, run `gh issue edit <blocked number> -R <repo> --add-blocked-by <blocker number>`. For a title or body
change, run `gh issue edit <number> -R <repo> --title '<literal title>' --body-file <absolute path of the body file>`.
Use only the flags for the change.

A title change passes the new title as one argument in single quotes, as `--title '<literal title>'` of the command
above shows. The undo step of the change is the same command with the exact old title in single quotes. The exact old
title is the title of the start read of [Before a post](#before-a-post), with no change of one character. The rule
covers the command that the session shows the user and the command that the session runs. A title can hold a backtick,
and the shell runs the text between two backticks as a command. The shell reads no character inside single quotes.

If a title holds a single quote, write each single quote of the title as `'\''`. For example, the title `It's ready`
becomes `--title 'It'\''s ready'`. A test with `printf` kept each of these characters of a title: `'`, a backtick, `$`,
`\` and `"`. The shell ran no command.

If the issue is in flight or closed, the session skips the write, and the session tells the user. The issue is in flight
when `tasker task status` lists a task for the full key of the issue. If `tasker task status` or a read of the issue
fails, the session skips the write, and the session tells the user.

If the hash read prints a hash that is not the start hash, the session skips the write, and the session tells the user.
In that case, the issue changed after the start of the draft. The session starts the draft again from the new title and
body, as [Before a post](#before-a-post) says. A second post after a failed compare of [Before a post](#before-a-post)
skips the hash read. The issue then holds the text of the failed post. A change of both the title and the body goes in
one write because the first write changes the hash.

Before the reads for a new blocked-by link, the session does a walk of the open blockers. The walk starts at the blocker
of the new link. The session reads the blockers of each issue with `--paginate` and the read command of
[The blocked-by links](#the-blocked-by-links). It follows only blockers with the `state` `open`, in lowercase, and it
reads each issue one time. If the walk reaches the blocked issue of the new link, the link closes a cycle. A cycle is a
chain of blocked-by links that comes back to its first issue.

If the walk finds a cycle, the session skips the write. It tells the user each issue of the cycle. If a read of the walk
fails, the session skips the write and tells the user. If the session reverses a link, it removes the old link before
the walk.

While no ticket of a cycle is in flight, a cycle stops each ticket of the cycle and each ticket that waits for one of
them. A walk in an earlier call can be old at the write, and this rule accepts that. On 2026-10-26, the link "#477 waits
for #572" closed a cycle of four issues, and GitHub took the link.

On 2026-11-12, the classifier of auto mode denied the compound call for the link "#863 is blocked by #756". That call
ran `tasker task status`, a state read, an `if` and the write. A compound call needs an allow rule for each part. A
redirect gets its own check.

A read in an earlier call can be old, because a task can start or the issue can close between the read and the write. On
2026-10-18, a new link of the relinked Docs chains landed on #302, which started after the planning session read the
tasks in flight. The same day, a script changed the body of #288 after #288 closed, because its check covered only the
tasks in flight.

The reads and the write are now separate calls of one session, a few seconds apart. The section already accepts an older
read: a walk in an earlier call can be old at the write. For #302, the read came at an earlier step of the planning, not
right before the write. On 2026-11-04, the body of #766 changed about 15 minutes after the post. The race paragraph
still removes a link that lands on a task in flight.

A link can still land on a task that started between the reads and the write. Then the session removes the link with the
command of [The blocked-by links](#the-blocked-by-links). The session tells the user that the link was a race. In that
case, the orchestrator did not skip a blocker.

Before a session asks the user to approve a write that the reads can skip, it runs `tasker task status` and reads the
issue state. The question names the result, for example: "#863 is in flight in orchestrator-docs, in
`awaiting_plan_review`. Do you want the link anyway?" One answer of the user then covers the case of a skip too. This
rule does not apply to a session that already has the approval of the user and does not ask.

On 2026-11-12, the main session asked the user to approve the link "#863 is blocked by #756". It said that no task ran
for #863, but it did not read `tasker task status` first. The user said "do it", and the guard printed
`IN FLIGHT: skip`. The session then needed a second question, and the user said "go ahead and add the link".

For a blocked-by link, the skip of an issue in flight covers only a soft blocker. A soft blocker is a link with no need
of the work of the other ticket, for example for two tickets that edit one file. A hard blocker is a link for a ticket
that needs the work of the other ticket. The session adds a hard blocker to an issue in flight, and it tells the user. A
direct word of the user to add a soft blocker overrides the skip for that link. The session does not remove a hard
blocker or a link of such a word as a race.

The paragraph before this one does not cover a closed issue, a failed read or a change of a title or a body.

## A recurrence

A recurrence is a problem that shows again while an open issue already covers its fix. A recurrence comment is a comment
on that open issue that gives the new case. A comment is a recurrence comment when its source reports a recurrence, as
defined above. This section covers each session, also during the work.

- A session that finds a recurrence and is not the planner sends the recurrence to the planner, as each lesson goes. The
  message names the open issue. For the orchestrator, the planner bullet of
  [The prompt of a task subagent](../orchestrator/pick-the-tickets.md#the-prompt-of-a-task-subagent) of
  pick-the-tickets.md gives the message.
- The planner drafts the recurrence comment. The comment gives the ticket, the date and the facts of the new case. The
  planner shows the draft to the user, as [Before a post](#before-a-post) says. Follow the exact mark rule in
  [Write requirements and facts in comments](../issue-text.md#write-requirements-and-facts-in-comments). The
  issue-review subagent checks the source-based recurrence classification, the mark and the facts of the new case
  separately. A missing or wrong mark is a finding. Keep the text of every posted comment. A pending draft without the
  mark stays in its draft and approval path.
- If the poster returns a missing or wrong mark, the planner starts a new issue-draft and issue-review path for the
  comment. The planner gets fresh user approval for the corrected text before another post attempt.
- Only for a recurrence comment on an open issue in `codeguru42/tasker`, preview the count and compare the target with
  the current board priority before asking for approval. Use the shared count and mark rules in
  [Marked comment count and priority](#marked-comment-count-and-priority). Apply the duplicate comparison in step 4 of
  [The steps of a comment post](../issue-post.md#the-steps-of-a-comment-post) to the proposed text and the marked
  comments already read for the preview. If a marked comment matches, show the current count and forecast no new
  comment. Otherwise, show the current count plus one. Show that exact preview with the draft and in its approval
  question. If no count was available, carry `none`. Do not replace the shown count with a fresh read during the
  approval handoff. If a preview read fails, give its command and error, and name the unknown part. If the comment count
  is known but the board read fails, preserve the count and say that the outcome is unknown. The actual count after
  confirmation controls the result. Skip the recurrence count and priority step for every other repo.
- The initial planner, an ad hoc planner with a role, an ad hoc planner of a session with no role, and a planner
  subagent each give one recommendation with the draft: no change, a priority, another milestone, or new blocked-by
  links. The user decides. A recommendation or approval of the comment alone is no explicit priority choice. A priority
  approved for this post round replaces the automatic raise. “No change” leaves the automatic rule in effect. The poster
  follows the existing role rules and makes any priority set. The planner makes no priority set in the post round,
  including when the priority step is skipped or fails. These rules follow the user's decision on 2026-11-30.
- After approval, the planner makes only an approved milestone or blocked-by link change in the same post round, under
  the existing rules for those changes.
- A change of the milestone follows [The milestone of an issue](../issue-subagents.md#the-milestone-of-an-issue) of
  issue-subagents.md. A change of the links follows [The blocked-by links](../issue-subagents.md#the-blocked-by-links)
  of issue-subagents.md, as for any issue. That also covers the read of `tasker task status` before a link.

On 2026-10-24, #406 showed the problem of #391 again during the work, not in a `/session-review`. The user said: "if we
see a recurrence we can bump up its priority and adjust the milestone and blockers."

The user gave the count thresholds on 2026-11-25: “also draft a new ticket that the second recurrence comment bumps a
ticket to P1 and the 4th bumps it to P0 automatically”. The user settled the remaining rules on 2026-11-30.

### Marked comment count and priority

Use the count and exact mark rules in this section for both the preview before approval and the actual result after
confirmation. A preview uses the marked comments and current board priority to forecast the result. It does not need a
confirmed comment URL, a confirmation URL match or a priority write. The planner carries the count shown at approval
through the handoff.

The poster runs the actual count only after a confirmed recurrence comment on an issue in `codeguru42/tasker`. The repo
and issue key from the handoff must identify that repo; a matching issue number alone gives no authority. Put this scope
gate before the count, state read, board read or set. For another repo, use the normal comment post and skip recurrence
preview and priority work.

Count all comment pages with:

`gh api --paginate --slurp 'repos/codeguru42/tasker/issues/<number>/comments?per_page=100'`

Follow the exact mark rule in
[Write requirements and facts in comments](../issue-text.md#write-requirements-and-facts-in-comments). Count all REST
pages and count each distinct comment ID once only when its body has `<!-- tasker:recurrence -->` as its entire first
line. A first line with extra text after the mark does not count. A mark on a later line does not count. Older comments
without the mark stay as posted and do not count. The preview uses this count as its starting count. Follow the exact
duplicate rule in [A recurrence](#a-recurrence) to set the preview count.

For the poster's actual count, retain the new post or exact existing match's `url` from
`gh issue view <number> -R <repo> --json comments`. In the paginated REST response, match that page URL to `html_url`;
`url` is the API URL. A different comment with the same body cannot replace it. The row at the matched page URL must
have that exact first line. If that row is missing or has a wrong mark, the count fails and no priority set runs, even
if other marked comments reach a threshold. A failed search, post or compare, a missing URL, or malformed or incomplete
count also fails the count and stops the priority step. The actual count includes the confirmed comment.

Count 1 has no automatic target. Counts 2 and 3 target `P1`. Count 4 and every later count target `P0`. The priority
order is `P0`, `P1`, no priority, then `P2`. For the preview count, follow the preview rule in
[A recurrence](#a-recurrence). Apply these targets and this order against the priority returned by the preview board
read. This is a forecast only. If that board read fails while the count is known, preserve the count and report the
outcome as unknown.

Decide whether a set can follow immediately after the confirmed count: when the count is 1 and there is no explicit
priority approved for this issue and post round, report `no target` and end the priority step. Do not read the issue
state or board. “No change” is no explicit priority. When an automatic target exists or an explicit priority was
approved, continue to the state and board reads below. Without an explicit choice, set the automatic target only when it
ranks above the current priority.

For the preview, read the current board priority with the full-URL filter below. Require exactly one card with `null`,
`P0`, `P1` or `P2`. Do not read the issue state or use this preview read for a later write.

For the poster, read the issue state with:

`gh issue view <number> -R codeguru42/tasker --json state -q .state`

Require `OPEN`. Read the board priority in a separate call by the issue URL. Use a fresh read for a possible write:

`gh project item-list 3 --owner codeguru42 --limit 1000 --format json --jq '[.items[] | select(.content.type == "Issue" and .content.url == "https://github.com/codeguru42/tasker/issues/<number>") | .priority]'`

Require exactly one card with `null`, `P0`, `P1` or `P2`. `[null]` is a card with no priority. A missing card, empty or
multiple result, unknown value, malformed output or failed read stops the set. Take fresh state and priority reads in
separate calls immediately before the write. Another actor can change the issue state or priority between those calls
and the write.

For an explicit `P0`, `P1` or `P2` that the user approved for this issue and post round, use only that priority, even
when it ranks lower than the automatic target. If it already matches the current priority, report that no write was
needed. Otherwise, set the approved priority. If there is no explicit approved choice, set the automatic target only
when it ranks above the current priority. Use [To set the priority of an issue](#the-project-board) and its option names
for the command. Make at most one set in the round.

A failed read or closed issue stops the set. A failed set keeps the comment and reports the command and error. A denied
set follows [the tool-block rule](tasker-commands.md#the-tool-block-rule). Make no second set or automatic fallback.

For example, three older unmarked comments and one marked comment give count 1 and no automatic target. A valid first
line followed by a second recurrence mark still counts once. A first line with trailing text after the mark does not
count. If a preview says 2 but the confirmed count is 3, use 3 and report both numbers. If the confirmed first marked
comment has count 1, the user approved `P2`, and fresh reads show an open issue with `P1`, set `P2` once. If either read
fails, report the failure and make no set. When the current priority is already `P2`, make no set. At count 1 with no
approved priority, or with “no change,” report `no target` without reading state or the board. At count 2 with no
explicit choice, read state and priority to decide whether to raise to `P1`. A user choice after the post follows its
existing priority request path and starts no new count.

## The blocked-by links

The rules for the links are in [The blocked-by links](../issue-subagents.md#the-blocked-by-links) of issue-subagents.md.
The commands below work with gh 2.101.0:

- To add a link: `gh issue edit <blocked number> --add-blocked-by <blocker number>`.
- To remove a link: `gh issue edit <blocked number> --remove-blocked-by <blocker number>`.
- Both commands take issue numbers.
- To read the links of an issue: `gh api repos/<owner>/<repo>/issues/<number>/dependencies/blocked_by`.

## The project board

- The board is the user project "tasker": https://github.com/users/codeguru42/projects/3 (number 3, id
  `PVT_kwHOACGSlc4BmiTL`). It is linked to `codeguru42/tasker`.
- The Status field has the id `PVTSSF_lAHOACGSlc4BmiTLzhlK7j4`. Its options are Todo (`f75ad846`), In progress
  (`47fc9ee4`) and Done (`98236657`).
- The field `Priority` has the id `PVTSSF_lAHOACGSlc4BmiTLzhlK7oI`. Its options are `P0` (`79628723`), `P1` (`0a877460`)
  and `P2` (`da944a9c`). `P0` is the highest priority, and `P2` is the lowest. The priority of an issue is the value of
  this field on the card of the issue. A card with no value has no priority.
- To set the priority of an issue:
  `gh project item-edit 3 --owner codeguru42 --url https://github.com/codeguru42/tasker/issues/<number> --field Priority --value <option>`.
  `<option>` is the name of an option of the field `Priority`, for example `P0`. This form and the form of the bullet
  "To move a card" need gh 2.97.0 or later.
- To read the priority of an issue:
  `gh project item-list 3 --owner codeguru42 --limit 1000 --format json --jq '.items[] | select(.content.type == "Issue" and .content.number == <number>) | .priority'`.
  The command prints the option, for example `P0`. If the card has no priority, it prints an empty line. If the issue
  has no card, the command prints nothing.
- For the recurrence priority step, use the full-URL filter under
  [Marked comment count and priority](#marked-comment-count-and-priority). It must find exactly one card and returns
  `[null]` for a card with no priority.
- `gh project item-list` lists at most 30 items by default. So each `gh project item-list` command of the docs gives
  `--limit 1000`.
- The list of `gh project item-list` can miss the card of an issue. On 2026-11-04, the list missed the card of the open
  issue #765, while `gh issue view 765 --json projectItems` showed the card in Todo. No one measured the cause. So the
  commands of the docs that change a card find the card from the issue, not from the list.
- A workflow of the board adds each new issue with the status Todo within a minute. The planner does not run
  `gh project item-add` for a new issue. The workflow sets no priority, so a new issue has no priority.
- The board moves an issue to Done when the issue closes. The board archives a closed item 7 days after its last update.
- To move a card:
  `gh project item-edit 3 --owner codeguru42 --url https://github.com/codeguru42/tasker/issues/<number> --field Status --value "<option>"`.
  `<option>` is the name of an option of the Status field, for example `In progress`.
- The gh token needs the scopes `project` and `read:project`. If `gh project item-edit` fails with "missing required
  scopes [project read:project]", the user runs `gh auth refresh -s project,read:project`.
- A fine-grained token cannot open a project of a user, because its Projects permission applies only to an organization.

## Milestones

[The milestone of an issue](../issue-subagents.md#the-milestone-of-an-issue) of issue-subagents.md gives the milestone
of each issue. The start of [The close of a milestone](../orchestrator/milestone-close.md#the-start-and-the-authority)
is the authority for the GitHub milestone closure of a milestone with no work left. The session that closes the
milestone needs no other word of the user for it.
[The end of an orchestrator](../orchestrator/pick-the-tickets.md#the-end-of-an-orchestrator) of pick-the-tickets.md
gives the report of an orchestrator when its milestone is done. This section gives the reads and the write of the
session that closes a milestone. That session is the orchestrator of the kind `claude` at its end.

First, the session reads the milestone with `gh api repos/codeguru42/tasker/milestones/<number>`. The read gives the
title, the state and the description of the milestone. If the state is `closed`, the session reports that state. It does
not open the milestone again, and it does not run the command again. The hold record is the start of the description, as
item 2 of [A milestone hold](working-with-the-user.md#a-milestone-hold) says. If the milestone is held, the session does
not close it and tells the user.

Then the session reads the open issues of the milestone and the tasks in flight of the milestone again. It reads the
open issues with `gh issue list --milestone "<title>" --state open --limit 1000 --json number`. The title comes from the
read above, because a title that no milestone has prints `[]` and exits with 0.

It reads the tasks in flight with `tasker task status --repo codeguru42/tasker`. The output has no milestone. For each
listed task, the session takes the issue number from the issue key of the task. It reads the milestone of that issue
with `gh issue view <number> --json milestone`. The task belongs to the milestone when that read gives the number of the
milestone of the close.

If new work belongs to the milestone, the milestone stays open. For the orchestrator,
[The end of an orchestrator](../orchestrator/pick-the-tickets.md#the-end-of-an-orchestrator) gives the next step.

If the reads work and no work is left, the session runs
`gh api -X PATCH repos/codeguru42/tasker/milestones/<number> -f state=closed`. If a read, the match or the command
fails, the session tells the user, and the milestone stays open. The session does not close the milestone after a failed
read. After the command, the session reads the milestone again with
`gh api repos/codeguru42/tasker/milestones/<number>`. It reports the GitHub milestone closure as done only after this
read shows the number of the milestone and the state `closed`.

The session does not run the command again after a write that worked. If the write or the read after it fails, the
session tells the user about the failure. It does not end its role, and it keeps the work for a later recovery. The
orchestrator gives the result in its report that the milestone is done.
