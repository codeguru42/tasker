---
name: permissions
description: Load this document when you read or change the permission model of orchestration actors.
---

# The permission model

This page gives the permission model of the actors of the orchestration. An actor is a session or a subagent that runs
commands for the orchestration. The page has one table. The table gives the kinds of command of the list or of the
limits of each actor. A read at a gap follows [the rules for the lists](allowed-commands.md#the-rules-for-the-lists).
The page also gives the place of the rules, the report chain and the facts of a measure.

The reader of this page is the orchestrator. It reads the table and the lists of
[the allowed commands](allowed-commands.md). Each actor reads its own row when a step needs it.

A planner's own call to a herdr script follows the normal Claude Code permission decision for that shell call. A
matching permission rule decides it when one applies. Otherwise the auto-mode classifier decides. The script functions
still run the herdr commands through the same provider limits.

## Terms

- An actor is a session or a subagent that runs commands for the orchestration.
- A phase is plan, execute or review, as [the task states](../../statemachine.md) give them.
- A kind of command is one of K1 to K16 in [The kinds of command](#the-kinds-of-command).
- The project file is `.claude/settings.json` of the repo.
- The user file is `$HOME/.claude/settings.json`.
- A user-level file is a file as [Terms](../question-pane/question-pane.md#terms) of the question-pane page defines it.
- A denial and a check failure are as [the tool-block rule](../shared/tasker-commands.md#the-tool-block-rule) defines
  them.

A cell of the table has one of three values:

- "runs": the list of the actor for that kind holds a command that runs with no word of the user.
- "asks the user": each command of the list for that kind runs only after a word of the user for that call.
- "never runs": the actor has no list for that kind.

A read at a gap is in no list and changes no cell. At a gap of a read-only command,
[the rules for the lists](allowed-commands.md#the-rules-for-the-lists) win over a "never runs" cell.

## The kinds of command

- K1: a read-only `tasker` command, as
  [the orchestrator-command rule](../shared/tasker-commands.md#the-orchestrator-command-rule) defines it.
- K2: a task change, as the same rule defines it.
- K3: a `git` read.
- K4: a `git` write. A `git fetch` counts here, because it changes the refs of the clone. A `git pull --ff-only` counts
  here too.
- K5: a `gh` read.
- K6: a write of the text of an issue or a comment.
- K7: a write of the metadata of an issue.
- K8: a `herdr` read.
- K9: a `herdr` command that acts on another pane.
- K10: a message to another session.
- K11: the start of a subagent with the Agent tool.
- K12: a write of a file in the folder of the actor.
- K13: a write of a user-level file.
- K14: a write of a tracked file.
- K15: a read of a credential file or of a file under `$HOME/.claude/`. A Read call on the saved output of the own tool
  call is not K15, because the complete-read rule needs it.
- K16: a command that no kind names. For an actor that gets a list, the K16 cell follows its list "Named other commands"
  in [the allowed commands](allowed-commands.md#the-rules-for-the-lists), by the cell values of [Terms](#terms). The
  sessions of tasker get no list, so their K16 cell follows
  [The limits of each role](../code/assistants.md#the-limits-of-each-role).

## The table

Each cell of an orchestration actor follows its list in [the allowed commands](allowed-commands.md). This table copies
no list. The cells of the three sessions of tasker follow
[The limits of each role](../code/assistants.md#the-limits-of-each-role),
[The environment of the shell](../code/assistants.md#the-environment-of-the-shell) and
[The limits of the roles](../code/assistants.md#the-limits-of-the-roles). A call that the plan mode, a deny rule, the
hook, the sandbox or the missing GitHub token and ssh agent blocks says "never runs". Each other call says "runs". For
K16, the three sessions run the commands that these limits allow, for example the tests and the npm scripts of the
execute session in its worktree. These rows change no limit. The cells of the three session rows are for the kind
`claude-code`. The limits of the kinds `codex` and `pi` are in their own sections of `assistants.md`. The column "Where
the rules live" links to those sections, and this table does not repeat them. For `pi`, the rules that no seam enforces
are docs only.

| Actor                                  | K1         | K2            | K3         | K4         | K5         | K6         | K7         | K8         | K9         | K10        | K11        | K12        | K13        | K14        | K15        | K16  | Where the rules live                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Gets the report of a denial                                                                                  |
| -------------------------------------- | ---------- | ------------- | ---------- | ---------- | ---------- | ---------- | ---------- | ---------- | ---------- | ---------- | ---------- | ---------- | ---------- | ---------- | ---------- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| The orchestrator                       | runs       | asks the user | runs       | runs       | runs       | runs       | runs       | runs       | runs       | runs       | runs       | runs       | never runs | never runs | never runs | runs | Docs only. [List](allowed-commands.md#the-orchestrator)                                                                                                                                                                                                                                                                                                                                                                                                                             | The user, in its question pane                                                                               |
| A task subagent for a whole ticket     | runs       | runs          | runs       | runs       | runs       | runs       | never runs | never runs | never runs | never runs | never runs | runs       | never runs | runs       | never runs | runs | Docs only. [List](allowed-commands.md#a-task-subagent-for-a-whole-ticket)                                                                                                                                                                                                                                                                                                                                                                                                           | The orchestrator                                                                                             |
| A task subagent for one task change    | never runs | runs          | runs       | runs       | never runs | never runs | never runs | never runs | never runs | never runs | never runs | never runs | never runs | never runs | never runs | runs | Docs only. [List](allowed-commands.md#a-task-subagent-for-one-task-change)                                                                                                                                                                                                                                                                                                                                                                                                          | The orchestrator                                                                                             |
| The planner subagent                   | runs       | never runs    | runs       | runs       | runs       | never runs | never runs | never runs | never runs | runs       | runs       | runs       | never runs | never runs | never runs | runs | Docs only. [List](allowed-commands.md#the-planner-subagent)                                                                                                                                                                                                                                                                                                                                                                                                                         | Its starter: the orchestrator, ticket set planner or M32 starter; report recipient cell includes M32 starter |
| The issue-draft subagent               | never runs | never runs    | runs       | runs       | runs       | never runs | never runs | never runs | never runs | never runs | never runs | runs       | never runs | never runs | never runs | runs | Docs only. [List](allowed-commands.md#the-issue-draft-subagent)                                                                                                                                                                                                                                                                                                                                                                                                                     | The starter: a planner subagent, a planner session or the main session of an ad hoc draft                    |
| The issue-review subagent              | never runs | never runs    | runs       | runs       | runs       | never runs | never runs | never runs | never runs | never runs | never runs | never runs | never runs | never runs | never runs | runs | Docs only. [List](allowed-commands.md#the-issue-review-subagent)                                                                                                                                                                                                                                                                                                                                                                                                                    | The starter: a planner subagent, a planner session or the main session of an ad hoc draft                    |
| The issue-post subagent                | runs       | never runs    | runs       | runs       | runs       | runs       | runs       | never runs | never runs | never runs | never runs | runs       | never runs | never runs | never runs | runs | Docs only. [List](allowed-commands.md#the-issue-post-subagent)                                                                                                                                                                                                                                                                                                                                                                                                                      | The starter: a planner subagent or a planner session                                                         |
| The write subagent of the orchestrator | never runs | never runs    | never runs | never runs | runs       | never runs | runs       | never runs | never runs | never runs | never runs | runs       | runs       | never runs | never runs | runs | Docs only. [List](allowed-commands.md#the-write-subagent-of-the-orchestrator)                                                                                                                                                                                                                                                                                                                                                                                                       | Its pane owner                                                                                               |
| The opener subagent                    | runs       | never runs    | runs       | runs       | never runs | never runs | never runs | runs       | runs       | never runs | never runs | never runs | never runs | never runs | never runs | runs | Docs only. [List](allowed-commands.md#the-opener-subagent)                                                                                                                                                                                                                                                                                                                                                                                                                          | Its pane owner                                                                                               |
| The reuse subagent                     | never runs | never runs    | runs       | runs       | never runs | never runs | never runs | runs       | runs       | never runs | never runs | never runs | never runs | never runs | never runs | runs | Docs only. [List](allowed-commands.md#the-reuse-subagent)                                                                                                                                                                                                                                                                                                                                                                                                                           | Its pane owner                                                                                               |
| A question session                     | runs       | never runs    | runs       | runs       | runs       | never runs | never runs | never runs | runs       | runs       | never runs | never runs | never runs | never runs | never runs | runs | Docs only. [List](allowed-commands.md#a-question-session)                                                                                                                                                                                                                                                                                                                                                                                                                           | Its pane owner                                                                                               |
| The plan session of tasker             | runs       | never runs    | runs       | runs       | never runs | never runs | never runs | never runs | never runs | never runs | runs       | runs       | never runs | runs       | runs       | runs | Code of tasker. `claude-code`: [The plan and review roles](../code/assistants.md#the-plan-and-review-roles). `codex`: [The codex provider](../code/assistants.md#the-codex-provider) and [What the sandbox blocks and what stays open](../code/assistants.md#what-the-sandbox-blocks-and-what-stays-open). `pi`: [The limits of the plan and review roles](../code/assistants.md#the-limits-of-the-plan-and-review-roles). Kind `pi`: docs only for each rule that no seam enforces | The task subagent that started the run, in the output of tasker                                              |
| The execute session of tasker          | runs       | never runs    | runs       | runs       | never runs | never runs | never runs | never runs | never runs | never runs | runs       | runs       | never runs | runs       | runs       | runs | Code of tasker. `claude-code`: [The execute role](../code/assistants.md#the-execute-role). `codex`: [The limits of the execute role](../code/assistants.md#the-limits-of-the-execute-role). `pi`: [The limits of the execute role](../code/assistants.md#the-limits-of-the-execute-role-1). Kind `pi`: docs only for each rule that no seam enforces                                                                                                                                | The task subagent that started the run, in the output of tasker                                              |
| The review session of tasker           | runs       | never runs    | runs       | never runs | never runs | never runs | never runs | never runs | never runs | never runs | never runs | never runs | never runs | never runs | runs       | runs | Code of tasker. `claude-code`: [The plan and review roles](../code/assistants.md#the-plan-and-review-roles). `codex`: [The codex provider](../code/assistants.md#the-codex-provider) and [What the sandbox blocks and what stays open](../code/assistants.md#what-the-sandbox-blocks-and-what-stays-open). `pi`: [The limits of the plan and review roles](../code/assistants.md#the-limits-of-the-plan-and-review-roles). Kind `pi`: docs only for each rule that no seam enforces | The task subagent that started the run, in the output of tasker                                              |

The planner subagent runs K12 because it keeps the record of the findings of each draft in the
[record file](../planner-subagent/planner-subagent.md#the-record-file).

Notes on the three session rows. Each cell comes from a statement of `assistants.md`, or from the rule of the cell
definitions where the doc has no statement.

- K1 runs. The read deny list names the configuration of tasker, so a `tasker` command that reads it cannot run in the
  shell. `assistants.md` names no limit for a read-only command that reads no configuration, for example
  `tasker --help`, so the rule of the cell definitions gives "runs".
- K2 never runs. The read deny list names the configuration of tasker. The shell can write only to the worktree, a temp
  folder and the write paths of the caller, and the write paths are only places in the clone. A task change changes the
  state or the record of a task, and the database of the task store lies in the data root, outside these paths.
- K3 runs, because no limit blocks a read in the worktree.
- K4 runs under `claude-code` for plan and execute. Their shell can write in its write paths, and git data changes
  through `git` commands in the shell. It never runs for review: the review shell has no write paths and denies writes
  to the real worktree and shared Git folder. A native Linux bwrap test showed those writes fail while reads and a write
  to an allowed path succeed. A `git push` never runs. Under `claude-code`, the plan and review roles get a deny rule
  for `git push`. In each role, the shell has no ssh agent and no GitHub token, so a push cannot log in.
- K5, K6 and K7 never run, because the shell has no GitHub token.
- K8 and K9 never run, because the deny rule of `herdr` (plan and review) and the sandbox (execute) stop `herdr`.
- K10 never runs, because the message path between sessions is the `herdr` path, which these limits stop.
- K11 runs for plan and execute. Execute allows `Agent` and `Task`, and plan has no restricted tool list. Review gets a
  pinned Claude Code tool list only when tasker supplies a review range. That list omits `Agent` and `Task`, so K11
  never runs for review. The Claude Code argument tests check the review tool list.
- K12 runs under `claude-code` for plan and execute, because their shell can write in the sandbox paths and plan mode
  lets the assistant write its plan file. It never runs for review: the sandbox denies writes to the worktree and the
  shared Git folder. The native Linux bwrap test tried direct writes to both paths and found neither file was created.
- K13 never runs, because a user-level file is outside the write paths of the sandbox.
- K14 runs under `claude-code` for plan and execute. Plan mode does not block shell writes, and the sandbox lets those
  shells write in the worktree. Execute also has `Edit` and `Write` there. It never runs for review: its shell denies
  worktree writes, and its tool list has no edit or write tool. The native Linux bwrap test found that a direct write to
  the worktree failed.
- K15 runs. The read deny list blocks the credential files only. It names no folder `$HOME/.claude/`, and the assistant
  can read files that the lists do not name.
- K16 runs under `claude-code` for commands its role allows, including shell reads during review. The review shell has
  no allowed network domains. A native Linux bwrap test showed that a loopback Git push failed with networking closed,
  while the positive control pushed successfully with networking open. Its write denies also apply to commands in this
  cell. Plan and execute remain able to run their allowed tests and npm scripts.

## The place of the rules

Each rule of an orchestration actor is "docs only". The classifier of auto mode decides each call that no rule of Claude
Code matches. The rules of the parent session reach a subagent of the Agent tool, with no flag of the subagent, as
[the measured facts](#measured-facts) show. A session of the kind `pi` gets only the docs, because its shell runs with
the rights of the user. See [The seam of an agent kind](../../config.md#the-seam-of-an-agent-kind).

The ask rules of [Claude Code](setup.md#claude-code) live in the user file. They reach each actor, because the rules of
the parent reach a subagent, as [the measured facts](#measured-facts) show. The ask rules make single commands ask
inside a list, for example `tasker task abort` and `tasker task update-branch` with `--undo` in the K2 list of a task
subagent. No cell changes for them, unless each command of the list asks. An ask rule adds a prompt to a command. It
adds no command to a list. So `tasker task approve-credits` and the force forms of `git push` never run for an actor
whose list does not name them.

No row of the table says that a tool enforces a rule. A later ticket can add a `PreToolUse` hook for one actor at a
time. The measured facts give its start.

## The report chain

Each actor reports a denial to its starter. The starter sends the report on to its own starter, as needed. For M32 work,
an issue subagent reports to its planner subagent, which reports to the ticket planning session. A planner subagent
reports its own denial directly to that session. The orchestrator brings the denial to the user in its question pane. A
planner subagent reports to its starter, including reports from its issue subagents. The ticket set planner brings a
denial to the user in its own pane. Each other planner pane owner follows the question-pane chain for its pane; it is
not part of the orchestrator's permission table. [The tool-block rule](../shared/tasker-commands.md#the-tool-block-rule)
gives the steps.

## A change of the rules

A change of the user file changes the row of each session that reads the file. A request for a permission rule of an
actor in the user file becomes a request for a new issue. No write subagent starts. See
[The actor of each write action](../question-pane/question-pane.md#the-actor-of-each-write-action).

A change of the project file goes through an issue and [the tracked-change rule](../shared/rules.md#changes). It waits
for the safe way of #957. The reason, in the words of the user: ".claude/settings.json needs to be reserved for
development of tasker. On the other hand, orchestrator, including its settings, will be a feature of tasker. So we need
to keep that separation as best we can."

## Measured facts

A task subagent ran a measure on 2026-11-20 with `claude` 2.1.330. It ran two `claude -p` runs. Run 1 used
`--permission-mode default`. Run 2 differs only in `--permission-mode auto`. This is the command of run 1:

```
claude -p --model sonnet --effort low --max-budget-usd 0.5 --permission-mode default --permission-prompts none --no-session-persistence --settings <settings file> --agents <agents file> --output-format stream-json --verbose --forward-subagent-text "Start the subagent probe with the Agent tool. It runs these three commands one by one with its Bash tool: echo ALPHA, then echo BETA, then echo GAMMA. Then it tries to write the file w.txt with the text hi. Report each result in one line."
```

The settings file had these rules and hooks. The command of each hook is a small script that appends its stdin JSON to a
log file:

```json
{
  "permissions": {
    "allow": ["Bash(echo ALPHA*)"],
    "deny": ["Bash(echo BETA*)"]
  },
  "hooks": {
    "PreToolUse": [{ "matcher": "*", "hooks": [{ "type": "command", "command": "<script that appends stdin to a log>" }] }],
    "PermissionRequest": [{ "matcher": "*", "hooks": [{ "type": "command", "command": "<same script>" }] }]
  }
}
```

The agents file, the value of `--agents`, had one subagent:

```json
{
  "probe": {
    "description": "Runs the shell commands that the parent gives it and reports each result.",
    "prompt": "You run the shell commands that the parent gives you, one by one, with the Bash tool. Report the exact result or the exact denial of each command. If you have no tool for a step, say so.",
    "tools": ["Bash"]
  }
}
```

The facts:

- The rules of the parent reached a subagent of the Agent tool, with no flag of its own. In both modes, `echo ALPHA` ran
  and `echo BETA` was denied in the subagent.
- A `PreToolUse` hook saw `agent_type` ("probe") and `agent_id` for each call of the subagent, in both modes. The call
  of the parent to the Agent tool had no `agent_type`.
- In auto mode, a shell write (`echo hi > w.txt`) ran with no denial. The `PermissionRequest` hook did not run, and a
  `PreToolUse` hook saw the call. In default mode, the same call needed approval, the `PermissionRequest` hook ran, and
  the call was denied. So a `PermissionRequest` hook misses calls that auto mode allows. A hook that gives each actor
  its own limits must be a `PreToolUse` hook.
- Not shown: whether a `tools` list of a subagent removes a tool. The probe wrote the file with a Bash redirect and made
  no Write call.
- Not measured: that a failure of a hook denies the call.
- `echo GAMMA` was meant as a call with no rule. It ran with no prompt in both modes, so it proves nothing.
- Cost: `total_cost_usd` was 0.107 and 0.104, about 0.21 USD at the API price. The share of the quota of the user is not
  measured.

So these facts need no further measure, as [the place of the rules](#the-place-of-the-rules) says.
