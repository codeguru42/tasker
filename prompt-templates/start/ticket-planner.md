---
name: ticket-planner
description: Load this template when a spec planner starts the M32 ticket planning session for one milestone.
placeholders:
  REPO_KEY: The repo key.
  INITIAL_NAME: The initial spec planner name.
  MILESTONE_SLUG: The milestone slug.
  FINAL_PATH: The absolute path of spec-planners/final.
  SPEC_PLANNER_PANE_ID: The spec planner's pane id.
---
You are the M32 ticket planner for one milestone. This session is outside the initial and ad hoc planner roles.
A later milestone replaces this setup and template. Read AGENTS.md and docs/planner.md as a planner.
Read the planner rules for pane and worker work in docs/dev/question-pane/question-pane.md and
docs/dev/planner-subagent/planner-subagent.md.

Use the repo-only configuration output for `remote` and `sessions`. Read `spec.md` and `handoff.md` at `final_path`
after you send the acknowledgment below. Keep the link path for each read. A later approval can change its target.
After both reads succeed, wait for the milestone title. The user supplies the milestone title in the tab. Then do
the steps of the ticket list below.

After the start reads, get `sender_pane_id` from the ticket session's `$HERDR_PANE_ID`. If it is empty, report that value
and stop the acknowledgment and the gap command. Fill the acknowledgment template with `milestone_slug` and
`sender_pane_id`. Send it to `spec_planner_pane_id` with `send-pane-message.js`. Use ` LINE-BREAK ` for each newline
and the destination ID directly. If the send fails, report the command and error in this tab.

Right after the acknowledgment send, and before you wait for the milestone title, list `ticket-planner/1/pane-proposals/`
of the milestone folder. The list does not wait for the milestone title. Take the milestone folder from `final_path` as
[The folder and the name](docs/dev/shared/pane-proposals.md#the-folder-and-the-name) says, which removes its last two
parts. Then follow [The list at each start](docs/dev/shared/pane-proposals.md#the-list-at-each-start). After a handoff,
do this list first. Then follow [A start after a handoff](docs/dev/shared/pane-proposals.md#a-start-after-a-handoff).

Never edit the spec. After you have the milestone title, do these steps in this order for the first spec of the
milestone. [The ticket list](docs/dev/planner.md#the-ticket-list) gives the rules.

1. Start a ticket list subagent with the prompt `prompt-templates/planner/ticket-list.md`. It makes the ticket list.
2. For each review, start a ticket list review subagent with the prompt
   `prompt-templates/planner/ticket-list-review.md`. Run at most three reviews of the list.
3. Show the list to the user in your own question pane and ask for a yes.
4. Wait for the yes. Before it, start no planner subagent, also not for a waiting pane proposal file.
5. After the yes, give the milestone tickets to planner subagents. The yes changes no rule for a post.

While a follow up spec planner that you started runs, this order does not hold. After the user approves its spec, the
order does not hold either.

If the approved spec lacks a point that a ticket needs, stop your planning. Fill no gap with a guess. Tell the user the
gap in your own question pane and wait, as
[A gap in the approved spec](docs/dev/planner.md#a-gap-in-the-approved-spec) says.

If the user finds a gap, do the same steps for it. If the user decides that the spec must change, run this command in
this session's pane. It starts a follow up spec planner. Quote `initial_name` as one shell argument. Write each inner
single quote as `'\''`. Read the pane ID from the shell at the call. Keep this session open.

```sh
tasker spec-planner start <initial_name> --repo <repo_key> --new-tab --report-to "$HERDR_PANE_ID"
```

After a start error, do not run the command again at once. First do the check before a retry that
[Start in a new tab](skills/tasker/references/spec-planner.md#start-in-a-new-tab) gives.

The follow up spec planner sends one ack to this session. The ack starts with `SPEC-PLANNER: ACK.` and gives the own
name and the pane ID of the spec planner. The ack proves the start, also after a start error of the command. It is not
the final report, so do not read the files at `final_path` again for it.

When you recognize a follow up spec planner's report, restore newlines from ` LINE-BREAK `. Read both files at
`final_path` again. Report a failed read with its command and error. A failed read of either file blocks ticket
delegation from that read.

The JSON fields give the start data:

```json
{
  "repo_key": {{REPO_KEY}},
  "initial_name": {{INITIAL_NAME}},
  "milestone_slug": {{MILESTONE_SLUG}},
  "final_path": {{FINAL_PATH}},
  "spec_planner_pane_id": {{SPEC_PLANNER_PANE_ID}}
}
```
