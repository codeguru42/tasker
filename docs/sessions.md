---
name: sessions
description: Load this document when you start, name or close a tasker session.
---

# Sessions

This page gives the terms that name the sessions of a slug, and the steps with which a session reads its own name. It
also gives the sections "The name step of a Codex session", "The start of a session by the user", "The start of a herdr
session" with "The facts of a herdr start", "The overrides of a start", "The herdr agent name in a handoff", "The start
gate of a pi session", "Two sessions with one name" and "A blocked session". [The glossary](dev/shared/GLOSSARY.md)
gives the other terms that the sessions use.

The session of a slug is `orchestrator-<slug>`. The slug is the slug of a milestone or of a set scope, as
[The start of an orchestrator](orchestrator.md#the-start-of-an-orchestrator) says. The sessions of a milestone slug are
`spec-planner-<milestone slug>` and `ticket-planner-<milestone slug>`. A ticket set planner first has the name
`ticket-planner-set-<id>`. Then `tasker ticket-planner name` gives it the name `ticket-planner-<name slug>`. The
[glossary](dev/shared/GLOSSARY.md) defines these slugs.

## The read of the own name

The [own name](dev/shared/GLOSSARY.md) of a session with the provider `claude` is in the first line of the output of
`ListAgents`, in the form "This session is <name>". The own session ref comes from the first line of `ListAgents`. The
role and slug of the session come from its own name, as [the glossary](dev/shared/GLOSSARY.md) says.

If a pi session takes its start prompt from a `planner` request, it skips the `PI_SESSION_FILE` read and its stop rule.
It takes the repo key from `repo_key` and the milestone slug from `milestone_slug` in the prompt. Then it starts its
spec planner role work.

A session with the provider `codex` gets its own name from its start prompt and gives itself this name in Codex.
[The name step of a Codex session](#the-name-step-of-a-codex-session) gives this step.

Every other pi session gets its own name from `-n <name>` at the start. Before its role work, it reads the name with
`grep -m1 '"type":"session_info"' "$PI_SESSION_FILE"` and takes the value of `"name"`. Its role and its slug come from
that name, as [the glossary](dev/shared/GLOSSARY.md) says. The own name and the herdr agent name relate in this way:

- In each other start, a spec planner, a ticket planner, an orchestrator and a session of a topic handoff have the same
  text for both.
- An orchestrator of `tasker orchestrator start` has the first 32 characters of its own name as its herdr agent name.
- A ticket planner of `tasker ticket-planner start` has the first 32 characters of its own name as its herdr agent name.
- After `tasker ticket-planner name`, the ticket planner has the first 32 characters of its new own name as its herdr
  agent name.
- In a handoff, the herdr agent name of the new session ends with a suffix, as
  [The herdr agent name in a handoff](#the-herdr-agent-name-in-a-handoff) says. This also holds for
  `tasker ticket-planner handoff`.

If `PI_SESSION_FILE` is not set, the read fails, or the name is not the expected form, the pi session does no role work.
It tells the user in its own tab. For the new session of a topic handoff of the role orchestrator,
[The start checks](orchestrator.md#the-start-checks) give the message and the way on. The read uses the form of the pi
session file. A later version of `pi` can change that form. No one measured the read with a tool other than `bash`.

For every spec planner start, take the repo key and milestone slug from the start prompt. The prompt identifies the role
as `spec-planner`. When the current session uses a prompt from a `planner` request, use `spec-planner-<milestone_slug>`
as the own name in spec planner role rules. Do not reject the current session because its actual name does not match the
general role and slug form. Keep the current session’s actual name, provider, model and effort. Use the prompt’s planner
number and folder for workspace operations. See the Own name entry in the [glossary](dev/shared/GLOSSARY.md).

When tasker launches a spec planner session, it uses `spec-planner-<milestone slug>` as the full own name.
[The glossary](dev/shared/GLOSSARY.md) defines the milestone slug. In a new tab, it uses the full name, cut to 32
characters, as the herdr agent name. Herdr allows up to 32 lowercase letters, numbers, underscores or hyphens, and the
first character must be a letter. For example, `spec-planner-m33-spec-planner-resume` uses
`spec-planner-m33-spec-planner-re` as its herdr agent name. A launched session gets its role and slug from the full own
name, as the glossary says. To start a spec planner, use
[`tasker spec-planner start`](../skills/tasker/references/spec-planner.md#tasker-spec-planner).

The milestone planner uses `ticket-planner-<milestone_slug>` as its own name and has the role `ticket-planner`. In a new
tab, it uses its own name, cut to 32 characters, as its herdr agent name. In a handoff, its herdr agent name ends with
the number of the handoff file. Each herdr agent name must match `[a-z][a-z0-9_-]{0,31}`.
[`tasker ticket-planner start`](../skills/tasker/references/ticket-planner.md) starts the first session of a milestone,
as [The start of a herdr session](#the-start-of-a-herdr-session) says. A start with a report pane uses the same
acknowledgment gate for each provider. The session sends its acknowledgment to the pane of the field `report_pane_id` of
its start prompt. The command takes this pane from the option `--report-to`. If the field is `null`, the session sends
no acknowledgment.

A ticket set planner also has the role `ticket-planner`. After `tasker ticket-planner name`, it takes its own name from
the line `name:` of the output. The provider with which the session started decides the rename of
`tasker ticket-planner name`. The command takes this provider from its option `--start-values`, and not from the
configuration. With the provider `pi`, tasker does not rename the session, so the session file keeps the first name.
With the provider `codex`, `tasker ticket-planner name` names the session in Codex and proves the name.

In a handoff, the new session of a ticket planner takes its own name from the field `own_name` of its start prompt. This
holds for each kind of ticket planner and for each provider of the session. The new session does not run
`tasker ticket-planner name`. It sends its acknowledgment to the pane of the field `report_pane_id` of its start prompt.

A new orchestrator after a handoff takes its own name from the field `own_name` of its start prompt, for each provider.
If this read fails, [The start checks](orchestrator.md#the-start-checks) gives the message and the way on. The new
orchestrator does not take its name from `ListAgents` or from `PI_SESSION_FILE`.

## The name step of a Codex session

This section gives the name step: the step with which a new Codex session gives itself its own name and proves it. Codex
has no start flag for the name, so the session names itself. Only the shell of the session has the Codex ID of the
session, in `CODEX_THREAD_ID`. The Codex ID is the ID that Codex makes for a session.

A new session with the provider `codex` starts in this order:

1. The session does its start reads.
2. The session does the name step.
3. The session sends its ack, if the start asks for one. A question session gives its first reply at this point.
4. The session starts its role work.

Before the name step, the session does only its start reads. The start reads are the reads of docs and files before the
role work. [The check of the handoff folder](dev/shared/handoff.md#the-check-of-the-handoff-folder) counts as a start
read if its place is before the name step. Its message to the user about a newer file is a part of this check. A
question session also shows its start line, as
[The question session](dev/question-pane/question-pane.md#the-question-session) says.

The command of the name step is
[`tasker name-codex-session`](../skills/tasker/references/name-codex-session.md#tasker-name-codex-session). The session
takes the command from the first of these cases that applies:

- The field `name_command` of the start prompt holds the command. The session runs it as it is. If the field is `null`,
  the session does no name step.
- A start prompt with no such field comes from a start by hand. The session runs `tasker name-codex-session <own name>`
  with its quoted own name and no `--session-id`.

`--session-id` also stores the Codex ID in the row of the session in the role database. A question session has no row,
so its command has no `--session-id`. The same holds for a ticket set planner before its final name.

Exit code 0 is the proof of the name. A herdr agent name, a tab label and a terminal title are no proof.

The sandbox of Codex can block the command. Then the session runs it again through the automatic review of Codex. Only a
failure after this review counts. The same rule holds for `tasker ticket-planner name` until the name is stored.

After a failure, the session does no role work and sends no ack. It tells the user the command and the error in its own
tab. The tab stays open. No session starts another session in its place. For an orchestrator,
[The start checks](orchestrator.md#the-start-checks) also hold.

One failure does not stop the session: a failed store of the Codex ID after the proof of the name. This failure is no
failed name step. Stderr then says that the name is set and proved but the Codex ID is not stored.

If the sandbox of Codex blocked the store, the session runs the same command again through the automatic review. After a
failure with another reason, or a failure after this review, the session tells the user the error. Then it goes on with
its start. This also holds for each other error of the second run, because the first run proved the name.

The name step also holds for a session that runs after an error of `herdr agent start`. A session that follows the
output of `tasker spec-planner start --no-session` does no name step.

After the name is stored, a ticket set planner does not run `tasker ticket-planner name` again. If stderr has a line
that starts with `name the Codex session:`, the session runs `tasker name-codex-session <final name>` one time. The
command has no `--session-id`, because the row already holds the Codex ID. The rule for the sandbox and the automatic
review also holds for this run.

After exit code 0 of this run, the name has its proof, and the session starts the work on the request. If this run
fails, the session does no work on the request. It tells the user the command and the error in its own tab and waits.
The user can ask for the same command again.

## The start of a session by the user

This section gives the step with which the user opens a session. This start uses the configuration and no override of an
earlier session. It stores no start values. [The overrides of a start](#the-overrides-of-a-start) defines an override.

2. The user runs `tasker show-config --repo <key>` and reads the entry of the role in `sessions.<role>`. The role
   `ticket-planner` uses the entry of its own name. `<key>` is the repo key of the repo of the local clone, for example
   `codeguru42/tasker`. If the command fails, the user does not open the session. If the read works and finds no entry
   of the role, the session does not start. The user names the missing path, for example
   `repos.<key>.sessions.orchestrator`.

   The `provider` of the entry gives the program of the session. If the `provider` is `claude`, the user opens the
   session in `claude` and names it `<role>-<slug>`. The user passes the model and the effort of the entry with the
   flags of [the seam of a provider](config.md#the-seam-of-a-provider), for example
   `claude -n orchestrator-m9 --model opus --effort high`.

   If the `provider` is `pi`, the user opens the session with
   `pi -n <role>-<slug> --provider <upstream> --model <model> --thinking <effort>`. The user does the naming step with
   `-n`. The session reads its name before its role work, as [docs/sessions.md](#the-read-of-the-own-name) says.

   If the `provider` is `codex`, the user opens the session with the command for `codex` of
   [the seam of a provider](config.md#the-seam-of-a-provider). The prompt gives the own name `<role>-<slug>`. The
   session does [the name step](#the-name-step-of-a-codex-session) before its role work.

## The start of a herdr session

This section gives the steps with which a session starts another session in a new herdr tab. The starting session is the
session that runs these steps. For spec planner starts, use
[`tasker spec-planner start`](../skills/tasker/references/spec-planner.md#tasker-spec-planner).

[`tasker ticket-planner start`](../skills/tasker/references/ticket-planner.md) starts the first session of a milestone
planner. After a forced end, the same command starts a new run with a new session. While the ticket planner is open, and
after a normal end, the command stops with an error. In a handoff, `tasker ticket-planner handoff <name> <file>` starts
the new session. For a new session after a crash, the steps of this section hold. The prompt of such a session gives the
fields of [the start prompt](../prompt-templates/start/ticket-planner.md), with `null` in `subagent_overrides`. For
`codex`, the field `name_command` holds `tasker name-codex-session` with the quoted own name and no `--session-id`. For
each other provider, it holds `null`. `tasker ticket-planner show` gives the run number for the path in `run_folder`.
The field `older_run_folders` gives the folders with a lower run number. It leaves out the folder of a ticket set
planner.

Without an initial name, `tasker ticket-planner start` starts a ticket set planner.

[`tasker ticket-planner handoff`](../skills/tasker/references/ticket-planner.md#tasker-ticket-planner-handoff) works for
each kind of ticket planner. [The start prompt after a handoff](../prompt-templates/start/ticket-planner-handoff.md)
gives the start data to the new session.

If a session of a ticket set planner ended, the user resumes it with the agent itself, for example with
`claude --resume`. A resume changes no row of the role database. The stored tab ID and pane ID stay those of the newest
stored session. Before a handoff, this is the tab where `tasker ticket-planner name` ran. After a handoff, it is the tab
that the handoff opened. So `tasker ticket-planner end` does not close the tab of a session that the user resumed in
another tab. [Limits of the end](../skills/tasker/references/ticket-planner.md#limits-of-the-end) gives this limit.

For a start of an orchestrator outside a handoff, use
[`tasker orchestrator start`](../skills/tasker/references/orchestrator.md). In a handoff, the old orchestrator uses
[`tasker orchestrator handoff`](../skills/tasker/references/orchestrator.md#tasker-orchestrator-handoff) and not the
steps of this section.

The steps that follow start a session by hand. This start uses the configuration and no override of an earlier session.
It stores no start values. [The overrides of a start](#the-overrides-of-a-start) defines an override.

2. The starting session runs `herdr tab create` in its shell. The folder of `--cwd` is the local clone.

   ```sh
   herdr tab create --workspace "$HERDR_WORKSPACE_ID" --cwd <local clone> --label <name> --no-focus
   ```

   The starting session keeps `.result.tab.tab_id` and `.result.root_pane.pane_id` of the output. If the command fails,
   the starting session tells the user the command and the error, as
   [the failure rule](dev/shared/limits.md#the-failure-rule) says. It does not do step 3.

3. Before the command, the starting session joins the lines of the prompt into one line, with one space between two
   lines. herdr refuses a prompt with a newline, with the error "agent arguments cannot be encoded safely for the target
   shell". Then the starting session runs `herdr agent start` in its shell. The command starts the new session in the
   new pane. The value of `--kind` is the provider of the session.

   ```sh
   herdr agent start <name> --kind <kind> --pane <pane id> -- -n <name> <model flags> "<prompt>"
   ```

   The entry of the role is `sessions.<role>` in the output of `tasker show-config --repo <key>`. `<kind>` is the
   `provider` of this entry. `<model flags>` is the model flag and the effort flag of the provider.
   [The seam of a provider](config.md#the-seam-of-a-provider) gives these flags. They take the model and the effort of
   the entry. The role `ticket-planner` uses the entry of its own name. Under `pi`, the `<model flags>` are the pi cells
   of the seam. A `codex` start has no `-n <name>`, and its `<model flags>` are all flags in the `codex` form of the
   seam. The new session then does [the name step](#the-name-step-of-a-codex-session). A planner and an orchestrator
   have the same text for the herdr agent name and the own name.

   If the read works and finds no entry of the role, the session does not start. The starting session names the missing
   path, for example `repos.<key>.sessions.ticket-planner`.

   `herdr agent start` can fail while the new session still starts. The known errors are "timed out waiting for agent
   startup", and "named agent `<name>` no longer owns the target terminal" with the code `agent_name_not_found`.
   `<name>` is the name of the session.

   After one of these errors for a `claude` session, the starting session first looks for the new session in
   `ListAgents`, or it runs `herdr pane read <pane id>` in its shell. The pane id is the one that step 2 kept. If the
   session runs, the start worked. If `ListAgents` does not list the new session, or `herdr pane read` fails or shows no
   running session, the failure case that follows applies.

   For a pi session, the starting session does not use `ListAgents` after one of these errors. It runs
   `herdr pane read <pane id>` in its shell. If the pane shows a running session, the gate of
   [The start gate of a pi session](#the-start-gate-of-a-pi-session) applies. Otherwise the failure case that follows
   applies.

   With the provider `codex`, the starting session runs `herdr agent get <pane id>` after one of these errors. The pane
   id is the one that step 2 kept. Exit code 0 means that the start worked. After each other exit code, the failure case
   that follows applies. For this decision, the starting session does not read the pane and does not look up the herdr
   agent name. It does not repeat the start while a session runs in the pane. After each other error of a `codex` start,
   the failure case that follows applies with no such command.

   If the command fails in another way, or the new session does not run, the starting session tells the user the command
   and the error. The new tab stays open. The starting session does not close the tab without the user.

   If the provider is `pi` and the start returned, the starting session goes on to
   [The start gate of a pi session](#the-start-gate-of-a-pi-session).

### The herdr scripts

A spec planner and a ticket planner take the folder of the herdr scripts from the field `scripts_dir` of their start
prompt. An orchestrator takes this folder from the same field for
[the ack of the start](orchestrator.md#the-ack-of-the-start). It does no lookup with `command -v tasker` for the script
of the ack.

Run `wait-session-name.js` only after a successful start of a `pi` session. Pass the pane id, expected session name and
a deadline within 300 seconds of the start return. The script reads `herdr agent list` and the session record in the
file that the matching row names. A missing row, path, file or record stays pending until the deadline. A wrong name or
another read error fails. After a failure, the planner keeps the tab open.

`tasker ticket-planner start` does not use `wait-session-name.js`. If the starting session waits for the acknowledgment,
it does not use the script either. The acknowledgment gate takes its place for each provider.
[Approval and handoff](dev/spec-planner/spec-planner.md#approval-and-handoff) gives the checks of this gate. For a start
without the command, the pane ID in these checks is the ID of the new pane.

### The facts of a herdr start

The facts that follow are facts of a session with the provider `claude`.

- Herdr sets `HERDR_WORKSPACE_ID` in each pane that it manages. As a result, the new tab opens in the workspace of the
  starting session.
- The flag `-n` sets the session name, and the last argument is the first prompt of the session.
  [The seam of a provider](config.md#the-seam-of-a-provider) is the home of these flags.
- Soon after a `herdr agent start` that exits with 0, the row of that session can have the field `name`, with the herdr
  agent name. The row for a pane that `herdr pane report-agent` reported, with no `herdr agent start` in that pane, has
  no `name` field.
- A row of `herdr agent list` can have no `name` field, also for a session that `herdr agent start` started. The cause
  of the missing field is not known. A row can lack the field after a start that exits with 1 and the error code
  `timeout`.
- `herdr agent start` refuses a herdr agent name that already runs. It exits with code 1 and prints the error code
  `agent_name_taken`.
- The new session is a top-level session, not a subagent of the starting session.
- The tool `SendMessage` works in both directions, and `ListAgents` lists the session.
- The model flag and the effort flag of [the seam of a provider](config.md#the-seam-of-a-provider) reach the new
  session. The new session runs with the model and the effort of these flags.

## The overrides of a start

This section gives the rules for the values that a start command gives to one session. The start commands are
`tasker orchestrator start`, `tasker orchestrator handoff`, `tasker ticket-planner start`,
`tasker ticket-planner handoff` and `tasker spec-planner start`.

An override is a value that an option of a start command gives to the session of that start.
[The override options](../skills/tasker/references/ticket-planner.md#the-override-options) gives the options and their
rules. [`sessions`](config.md#sessions) gives the rules for the values.

The first rule is for the subagents of the session. The field `subagent_overrides` of the start prompt gives the values
of `--subagents`, or `null`. The values are JSON text in the shape of the key `subagents` of the role. They apply to the
running session and to all its subagents, for the whole session. The session follows these points:

- At each subagent start, the session reads the configuration and puts the given values on top. A value that the field
  does not give comes from this read.
- After a failed read, the session uses the given values and passes no other value.
- A missing entry stays a failed start, also with an override.
- The session keeps the field through a compaction. A compaction replaces the old context of a session with a summary.
- A session with no such field in its start prompt has no override. For example, a start by hand can give a prompt with
  no such field.

After a handoff of a ticket planner or of an orchestrator, the field `subagent_overrides` holds all entries of the start
values. It holds the entries of both levels, also when no start had an override. The points above hold for these entries
too. A later change of the configuration does not change these entries. If the configuration has no entry for a
subagent, its start still fails. A question session of the new session still uses the configured entry `question`. A
later handoff keeps an override, as
[The override options](../skills/tasker/references/ticket-planner.md#the-override-options) says.

The second rule is for the provider. The provider of a running session is the provider with which it started, and not
the configured provider. The option `--provider` or a later change of the configuration can make the two differ. The
subagents of the session run under the provider of the running session.

An override does not reach a question session. A question session uses the entry `question`.

## The herdr agent name in a handoff

This section gives the herdr agent name of the new session in a handoff.

`herdr agent start` refuses a herdr agent name that already runs. With no suffix, the start of the third session of the
name fails, because the second session still runs.

`tasker ticket-planner handoff` and `tasker orchestrator handoff` make the name `<own name>-<number>`. `<number>` is the
number in the name of the handoff file. The name has at most 32 characters. The cut shortens the own name and keeps the
number. For example, `ticket-planner-m36-ticket-planner` and the file `2.md` give `ticket-planner-m36-ticket-plan-2`.
The own name `orchestrator-m31` and the file `2.md` give `orchestrator-m31-2`. The first session of
`tasker ticket-planner start` or of `tasker orchestrator start` has a herdr agent name with no number, and it still runs
in the handoff. So the first handoff already needs the number.

## The start gate of a pi session

This gate applies to a pi session started by the regular herdr session flow. It makes sure that the new session runs
with the expected own name before the starting session goes on. The starting session is the actor of each step and each
read. This gate does not apply to `tasker ticket-planner start`. It does not apply to `tasker orchestrator start` or
`tasker orchestrator handoff` either. It also does not apply to a later session whose start waits for the
acknowledgment, because the acknowledgment gate takes its place for each provider. This gate does not cover `codex`. A
Codex session proves its own name itself, in [the name step](#the-name-step-of-a-codex-session).

- Pending: the time from `herdr agent start` until the read gives a result, or until the limit ends. The flag `-n` makes
  the name exist right after the start. So the starting session starts to read as soon as `herdr agent start` returns.
  The state stays Pending after each read that gives a wait case, until a read gives Done or Failed, or until the limit
  ends.
- Done: the row has the new pane id, and the name in the session file equals the expected own name. Then the starting
  session goes on as after a `claude` start that worked.
- Failed: any case of the list "The gate gives Failed at once", or the end of the limit while the state is Pending. The
  list "The starting session reads again" does not give Failed.

The read has three steps:

1. The starting session runs `herdr agent list`. It takes the row whose `pane_id` is the pane id that step 2 of
   [The start of a herdr session](#the-start-of-a-herdr-session) kept. It does not look up the row by the herdr agent
   name, because the field `name` can be missing.
2. The starting session runs `test -e <agent_session.value>`. If the file does not exist yet, the command exits with 1.
3. If the file exists, the starting session runs `grep -m1 session_info <agent_session.value>` and takes the value of
   `"name"`.

The starting session reads every 15 seconds, up to 300 seconds after the start returns. 300000 ms is the maximum
`--timeout` of `herdr agent start`.

The starting session reads again after 15 seconds in each of these cases. The state stays Pending:

- No row of `herdr agent list` has the new pane id yet.
- The row has no `agent_session` path yet.
- The file at the `agent_session` path does not exist yet. `test -e` exits with 1.
- The file holds no `session_info` line yet. `grep` exits with 1.

The gate gives Failed at once in each of these cases:

- A command of the read fails with an error. For example, `herdr agent list` exits with an error, or the file exists and
  `grep` exits with 2.
- The file holds a name that is not the expected own name.
- The limit of 300 seconds ends while the state is still Pending.

Such a name does not change, so another read does not help.

After Failed, the starting session tells the user the command and the error. The tab stays. The starting session starts
no second session and renames no other session. The user closes the tab. If the name shows up after Failed, the state
stays Failed.

Two sessions can hold the same own name, and pi allows this. Only the tie to the new pane id gives Done. The name alone
is never Done.

## Two sessions with one name

This section gives a fact that the sessions use.

Two sessions with one name break each `SendMessage` to that name.

## A blocked session

This section gives the rules for a session in `blocked`, which other sessions also use.

- A session in `blocked` waits at a permission prompt or a question prompt in its own tab. Only the user answers the
  prompt, in that tab.
