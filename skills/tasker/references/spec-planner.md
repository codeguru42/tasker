---
name: spec-planner
description: To start, end, or approve a spec planner, or to read or write its files with tasker, load this reference.
---

## `tasker spec-planner`

Use `tasker spec-planner start` to start a new spec planner. This command needs no issue key and changes no task state.
You can also print its start prompt for the current session with `--no-session`. See the
[planner request](../SKILL.md#run-a-command) in the tasker skill.

A spec planner prints its report with [`tasker spec-planner report`](report.md#tasker-spec-planner-report).

```text
tasker spec-planner start <initial name> [--repo <key>] [--new-tab] [--no-session] [--report-to <workspace:pane>] [--points <file>] [<override options>]
```

[The override options](#the-override-options) change the provider, the model and the other values for one start.

Each start makes a new spec planner. tasker finds the earlier spec planners of a milestone by the repo key and the
milestone slug, not by the exact initial name. For example, `Spec Work` and `Spec-Work` both give the milestone slug
`spec-work`, so they name one milestone.

The number of the new spec planner is 1 more than the highest number of the milestone. If the milestone has no spec
planner, the number is 1.

If an earlier spec planner of the milestone ended, the start copies the files of the approved spec. The copies go into
the `spec/` folder of the new spec planner. If the milestone has no approved spec, this `spec/` folder is empty.

If the newest spec planner of the milestone is open, the start fails. It makes no folder, opens no tab and starts no
session. tasker prints this error on stderr and exits with code 1:

```text
the milestone spec-work already has an open spec planner in tab w1:t2
initial name: "Spec Work"
The command below closes the stored tab and abandons the spec. If the handoff is complete, run it without --force.
If no session continues its work, end it before a new start: tasker spec-planner end --force --repo 'codeguru42/tasker' -- 'Spec Work'
```

If tasker stored no tab ID for the open spec planner, the first line is different:

```text
the milestone spec-work already has an open spec planner, but its tab is not known
```

The second line gives the initial name that tasker stored. The third line warns about the command. If tasker stored no
tab ID, the command closes no tab. The fourth line gives the command that ends this spec planner. If a session continues
the work of the spec planner, the user does not run this command. If
[the handoff is complete](#the-checks-of-the-handoff), the user runs it without `--force`.

Each start makes the missing folders of the planner. If the question state file is missing, the start also makes one
with no question. The folder of the new number can exist before the start, because an earlier start did not open its
tab. A start keeps the question state file and the decision files that exist. See
[the data-root folders](../../../docs/dev/code/data-root.md#folders) for the paths.

## End a spec planner

If no session will continue any part of the spec planner's work, use this command:

```text
tasker spec-planner end <initial name> [--repo <key>] [--force]
```

You can run the command from any terminal. It finds the milestone of the spec planner with this exact initial name. It
then uses the spec planner with the newest start of the milestone. It starts no session and changes no task state. A
name miss can create an empty role database.

Choose the repo as described in [Choose the repo](#choose-the-repo). See [the start behavior](#tasker-spec-planner) for
what the next start does after End.

### The checks of the handoff

Without `--force`, End first makes sure that the handoff of the spec planner is complete. It does these checks in this
order:

1. The question state file has no question with the state `open`.
2. The stored tab has no pane other than the stored pane of the spec planner. If tasker stored no tab ID or the tab is
   gone, this check passes.
3. The spec has an approval.
4. The file `final/spec.md` of the spec planner exists.
5. The file `final/handoff.md` of the spec planner exists.
6. The outside link `ticket-planner/outside-spec/<n>` of the milestone exists. `<n>` is the number of the spec planner.
   End does not follow the link.
7. A ticket planner started for the milestone. A ticket planner with a forced end does not count.

A failed read is a failed check. For a file, the line is `cannot read <path>: <error>`. The question state file must
exist, so a missing one is also a failed read. One failed check does not stop the next check. If one or more checks
fail, End prints one list on stderr and exits with code 1. It then changes no row and closes no tab. For example:

```text
spec planner 1 cannot end:
- these questions are open: sp-1.2
- the tab w1:t2 has 1 other pane
- the spec has no approval
- /data/codeguru42-tasker/spec-work/spec-planners/1/final/spec.md does not exist
- /data/codeguru42-tasker/spec-work/spec-planners/1/final/handoff.md does not exist
- /data/codeguru42-tasker/spec-work/ticket-planner/outside-spec/1 does not exist
- no ticket planner started for the milestone
```

### The mark and the tab

After the checks, End marks the spec planner as ended and then closes the stored tab. On success, it prints one line
with the repo key, the initial name and the number of the spec planner.

If the command closes its own tab, this line can be missing. The mark stays, because End writes it before the close.

If the tab is gone, End still passes. If tasker stored no tab ID, End closes no tab and calls no herdr command.

If herdr reports a failed close, End reads the tab one time. If the tab is gone, the end is good. Otherwise End removes
the mark that this run wrote, prints `cannot close the tab <tab id>: <error>` and exits with code 1.

You can run End again for an ended spec planner. Without `--force`, the second run does the checks again. It keeps the
first mark. If the stored tab still exists, the second run closes it. If this close fails, the spec planner stays ended.

### A forced end

CAUTION: Before you use `--force`, make sure that you need no pane of the stored tab. The command closes the tab with
each pane in it. After a start in the current terminal or with `--no-session`, this is the tab of your shell.

Use `--force` only for a spec planner that the user gave up. It skips all checks of the handoff. It makes no outside
link for the proposals of the spec planner.

### Errors of the end

End exits with code 1 in these cases:

- `--repo <key>` names no configured repo. The error is `repo key not found: <key>`.
- Without `--repo`, tasker cannot read the Git origin or find exactly one matching configured repo.
- No planner exists for the exact repo and initial name.
- [A check of the handoff](#the-checks-of-the-handoff) fails.
- herdr cannot close the stored tab. The error is `cannot close the tab <tab id>: <error>`.
- End cannot remove its mark after a failed close. The line `cannot remove the end mark from the role database: <error>`
  then comes after the error of the close. The spec planner stays ended. When you can close the tab, run End again.
- The role database cannot be read or written.
- [The change from `planner.db`](#the-change-from-plannerdb) fails.
- [The layout migration](#the-layout-migration) fails.

## The change from `planner.db`

The role database is the file `roles.db` in the data root. It holds the spec planners, the ticket planners, the
orchestrators and their starts. An older tasker named this file `planner.db`. The spec planner commands `start`,
`approve`, `end`, `show-spec`, `write` and `show-handoff` use the role database. The commands
`tasker ticket-planner start` with an initial name, `tasker ticket-planner name` and `tasker orchestrator start` also
use it. The same holds for `tasker ticket-planner close-tab`, `tasker ticket-planner end`, `tasker ticket-planner show`
and `tasker ticket-planner show-proposals`. If only `planner.db` exists, each of these commands renames it to `roles.db`
before its first read or write. All its rows stay. If this passes, tasker prints nothing about it.

If tasker cannot open or rename `planner.db`, the command prints the error on stderr and exits with code 1. The rows
then stay in `planner.db`, and tasker makes no `roles.db`.

## The layout migration

The spec planner commands `start`, `approve`, `end`, `show-spec`, `write` and `show-handoff` open the role database. The
commands `tasker ticket-planner start` with an initial name, `tasker ticket-planner name` and
`tasker orchestrator start` also open it. The same holds for `tasker ticket-planner close-tab`,
`tasker ticket-planner end`, `tasker ticket-planner show` and `tasker ticket-planner show-proposals`. Each of these
commands then runs the missing layout steps. A layout step moves old planner files and old orchestrator files to their
new paths. If a GitHub repo has an old orchestrator folder, a step reads the milestones of the repo with `gh`. If the
layout migration passes, tasker prints nothing about it. If a step cannot finish, tasker prints the error on stderr and
exits with code 1. The command then does no work of its own.

One layout step moves the input files of the approved write actions of the planners from `/tmp/tasker/` into the data
root.

tasker prints one line for each problem that it finds before the moves of a step. It then moves no file of that step.

- `conflict: "<source>" to "<target>": <reason>`: tasker cannot put the file at its new path. The reason names the
  cause.
- `cannot read "<path>": <error>`: tasker cannot read a file or folder.
- `invalid move: "<from>" to "<to>": <reason>` or `invalid moves: ...`: the paths of a step do not fit each other.
- `step <n> failed: <error>`: tasker cannot find the moves of step `<n>`. For example, it cannot list a folder, or a
  `gh` call fails.

These errors can also occur:

- `cannot move "<source>" to "<target>": <error>`: one move failed. The files that moved before it stay at their new
  paths.
- `another process blocks the layout migration or the database: <error>`: another process holds the database, and the
  wait of tasker ended at its limit.

After you remove the cause, run the same command again. tasker goes on with the files that did not move.

One layout step moves the old pane proposal files of the ticket planners into their queue folder `proposals/`. If the
name of a file is taken, the file gets the next free number.

## Choose the repo

If you pass `--repo <key>`, tasker uses that configured repo. If you omit `--repo`, tasker reads the current Git
folder's `origin` URL. It selects the repo whose configured remote matches that URL exactly.

## Where to run it

Run every start in a herdr pane. tasker requires `HERDR_PANE_ID` in the form `<workspace>:<pane>`, also with
`--report-to` or `--no-session`. tasker checks only this form. A well-formed ID can pass after its pane closes.

By default, tasker starts the session in the current terminal. The provider is the value of `--provider`, or else the
provider of the entry `spec-planner`. With `--new-tab`, tasker starts the session in a new herdr tab. With
`--no-session`, tasker starts no session and prints the filled start prompt on stdout. The prompt is the complete stdout
result. The current session can use it to start spec planner role work.

Pass `--no-session` before or after the initial name. Commander also accepts `--repo` and `--report-to` in their
space-separated and equals forms. Help flags print help without starting a planner. Missing arguments and unknown flags
follow Commander’s normal errors.

For `--no-session`, tasker still loads the full configuration and makes sure that it is valid. This start needs the
entries `spec-planner` and `question` of [`sessions`](../../../docs/config.md#sessions). It uses only the subagent
values of the entry `spec-planner`. The current session keeps its own provider, model and effort.
[The override options](#the-override-options) gives the options that this start refuses. tasker makes sure that the repo
key and the pane ID are valid. It prepares the planner folder and stores the start in the role database. tasker closes
the database before it prints the prompt. If it cannot store the start, stdout stays empty.

Each start stores a tab ID, a pane ID and the report pane. A start that opens a new tab stores the IDs of this tab. A
start in the current terminal and a start with `--no-session` store `HERDR_TAB_ID` and `HERDR_PANE_ID` of the shell that
runs the command. If `HERDR_TAB_ID` is missing or blank, the stored tab ID is null and the start goes on. The report
pane is the value of `--report-to`, or null without this option.

The field `tab` of the start prompt gives only the tab that the start made. For a start in the current terminal and a
start with `--no-session`, this field is null.

The field `scripts_dir` of the start prompt gives the absolute path of the folder `herdr-scripts/` of the tasker package
that runs the command. Each form of the start gives this field.

The option `--points <file>` names a file with the points that the spec planner must add to the spec. Each form of the
start takes this option. The field `points_path` of the start prompt gives the absolute path of the file. If the path is
relative, tasker resolves it from the current folder. tasker does not make sure that the file exists. Without the
option, the field is `null`.

## The override options

These options change the values of the entry `spec-planner` for one start. They do not change the configuration file.

- `--provider <provider>`: the provider of the session and its subagents, `claude` or `pi`.
- `--model <model>`: the model of the session.
- `--effort <effort>`: the effort of the session, `low`, `medium`, `high`, `xhigh` or `max`.
- `--config <json>`: a JSON object. Its keys go on top of the `config` of the entry, and `null` as a value removes the
  key. If the provider changes, the keys are the whole new `config`.
- `--subagents <json>`: a JSON object in the shape of the key `subagents` of the entry. It can name only some subagents.
  Each value that it does not give stays.

The option `--provider` is not the flag `--provider` of pi, which takes the upstream. A new provider needs a fitting
model for the session and for each subagent. If the old `config` does not fit the new provider, also give
`--config '{}'`. For example, this value of `--subagents` changes only the effort of the write subagent:

```text
--subagents '{"write": {"effort": "high"}}'
```

The start prompt gives the values of `--subagents` in the field `subagent_overrides`. The session puts them on top of
the configuration at each subagent start, as
[The overrides of a start](../../../docs/sessions.md#the-overrides-of-a-start) says.

`--no-session` refuses `--provider`, `--model`, `--effort` and `--config`. The current session already runs with its own
values. The error is `--no-session does not accept <options>: the current session goes on with its own values`, and
`<options>` names each refused option. With `--no-session`, `--subagents` changes the values of the subagents of the
current session.

tasker stores the start values and the session ID of the session in the role database.
[The role database](../../../docs/dev/code/data-root.md#the-role-database) gives the columns.

A start with `--no-session` stores only the subagent values of the entry `spec-planner`, with `--subagents` on top. It
stores no session ID and no other start value. tasker compares these values with the provider of the entry
`spec-planner`, and not with the provider of the current session. tasker does not know that provider.

Each of these errors stops the command with exit code 1, before it makes a folder, a tab or a row:

- `--config is not valid JSON: <error>`
- `--config must be a JSON object`
- `--subagents is not valid JSON: <error>`
- `--subagents must be a JSON object`
- `the start values of the role spec-planner are not valid:`: the values do not fit together. One line for each problem
  follows, in the form `  - <problem>`.

An unknown provider or an unknown effort gives an error that lists the allowed values.

## Start in the current terminal

For example, run this command in a herdr pane:

```sh
tasker spec-planner start "M32 — Initial Planner" --repo codeguru42/tasker
```

tasker starts the session with the values of `sessions.spec-planner` and the override options on top. tasker waits for
the session to end and returns its exit code. It reports session errors and signals on stderr. If the session cannot
start, the spec planner is still open. Before you run the start again, end the spec planner with
[a forced end](#a-forced-end), because its handoff is not complete.

The terminal sends SIGINT to tasker and its child. tasker waits while the child handles SIGINT. If tasker receives
SIGTERM, it sends SIGTERM to the child and waits for it to end.

## Start in a new tab

`--new-tab` opens a tab in the workspace of your current herdr pane. tasker starts the session in the new pane. On
success, it prints the tab and pane IDs. If tab creation fails, tasker prints the error and exits with code 1.

A start error is an error of `herdr agent start` in the new tab. After each start error, tasker prints these parts on
stderr:

- The start error and its code, or only the error for a start error with no code
- The tab ID and the pane ID
- The sentence `The session can still run in pane <pane id>.`

tasker prints no screen text and exits with code 1. The new tab and the stored start stay in place, so the spec planner
is open.

Before a retry, the agent that ran the start runs `herdr agent get <pane id>` with the pane ID of the error. The result
decides the next step:

- If the command exits with 0, a session runs in the pane. The agent does not run the start again.
- If the command exits with 1 and the error code `agent_not_found`, the user first runs
  `tasker spec-planner end --force` for the open spec planner. The end needs [`--force`](#a-forced-end), because the
  handoff is not complete. The agent then runs the start again. This start makes a spec planner with the next number.
- After each other result, the agent does not retry. It reports the error.

This command can miss a session that still starts.

The option `--report-to <workspace:pane>` names the pane that gets the ack and the reports. The ack is one message that
says that the spec planner started. A [follow up spec planner](../../../docs/dev/shared/GLOSSARY.md) also sends its
final report to this pane. Each other spec planner gives its final report in its own tab. The field
`follow_up_spec_planner` of the start prompt says whether a spec planner is a follow up spec planner.

An agent that starts a spec planner in a new tab passes its own `$HERDR_PANE_ID` with this option. A user who runs the
command from a shell leaves the option out. Then the session sends no ack. With `--no-session`, the current session
follows the prompt and sends the ack.

The session name is `spec-planner-<milestone slug>`. The milestone slug is the initial name in lower case, with one `-`
for each run of other characters. For example, `M32 — Initial Planner` gives `m32-initial-planner`. See
[the session naming rule](../../../docs/sessions.md#the-read-of-the-own-name). Run `tasker spec-planner start --help`
for the full option list.

## Errors

Each listed failure exits with code 1 before tasker starts a session. The errors of
[the override options](#the-override-options) do the same.

- `--report-to` needs a workspace and pane ID separated by one colon, with no spaces.
- `--repo <key>` must name a configured repo. An unknown key gives `repo key not found: <key>`.
- Without `--repo`, tasker must read the current Git origin and find exactly one matching repo. Pass `--repo <key>` if
  it cannot.
- The initial name must contain an ASCII letter or digit.
- The entries `spec-planner` and `question` of the repo must exist. The error is
  `repos.<key>.sessions.<role> is missing: add this entry to the configuration file`. tasker prints one line for each
  missing entry.
- `HERDR_PANE_ID` must be set and have the form `<workspace>:<pane>`.
- tasker must be able to read the role database.
- [The change from `planner.db`](#the-change-from-plannerdb) must pass.
- [The layout migration](#the-layout-migration) must pass.
- The newest spec planner of the milestone must not be open. See [the start behavior](#tasker-spec-planner) for the
  error.
- If the approved-spec link `spec-planners/final` exists, tasker must be able to read the approved spec. The error is
  `cannot read approved spec at <link path>: <cause>`.
- tasker must be able to make each missing folder of the planner and its question state file.

## `tasker spec-planner approve`

Use this command to record approval of a running spec planner’s spec. Give the exact initial name that you used to start
the planner.

```text
tasker spec-planner approve <initial name> [--repo <key>]
```

[Choose the repo](#choose-the-repo) gives the repo rules. The approval command needs no issue key or herdr pane.

tasker stores the approval with the spec planner that has the newest start for the repo and the milestone slug. The
approval belongs to the spec planner. tasker then points `spec-planners/final` at the numbered `final/` folder of that
spec planner. A later approval points the link again. See
[the data-root layout](../../../docs/dev/code/data-root.md#folders).

On success, tasker prints `approved spec: <link path>` on stdout and exits with code 0.

### Approval errors

On failure, tasker prints the error on stderr and exits with code 1.

- If the repo key is unknown, tasker prints `repo key not found: <key>`.
- If tasker fails to read the Git origin or find a unique exact match, it tells you to pass `--repo <key>`.
- If no spec planner has the exact initial name, tasker reports the repo key and the given name.
- If the newest start for the milestone slug has a different initial name, tasker reports the repo key, the milestone
  slug and both names. It stores no approval and leaves the link as it was.
- If the planner is ended, tasker reports the repo key, milestone slug, and end of the work.
- If tasker fails to open, read, or write the role database, it prints the database error.
- If [the change from `planner.db`](#the-change-from-plannerdb) fails, tasker prints its error. It stores no approval.
- If [the layout migration](#the-layout-migration) fails, tasker prints its error. It records no approval.
- If the link step fails, tasker prints `cannot update approved spec link at <link path>: <cause>`. The approval stays
  in the role database. A retry records a new approval and tries to update the link again.

## `tasker spec-planner show-spec`

Use this command to print the approved spec of a milestone. With `--working`, it prints the working spec of the spec
planner with the newest start. The working spec is the text that a spec planner still changes.

```text
tasker spec-planner show-spec <milestone> [--repo <key>] [--working]
```

`<milestone>` is the exact initial name of the spec planner, as for `approve`. [Choose the repo](#choose-the-repo) gives
the repo rules.

On success, stdout holds the exact text of the file, with no added line end. The command exits with code 0. The approved
spec is the file `spec-planners/final/spec.md` of the milestone. The working spec is the file `spec/spec.md` in the
numbered folder of the spec planner.

The command never prints one spec in place of the other. If the file is missing, the command prints one of these errors
on stderr and exits with code 1:

- `the milestone <milestone slug> has no approved spec at <path>`
- `spec planner <n> of the milestone <milestone slug> has no working spec at <path>`

If tasker cannot read the file, the error is `cannot read the approved spec at <path>: <error>` or
`cannot read the working spec at <path>: <error>`. See also [the shared errors](#errors-of-the-file-commands).

## `tasker spec-planner write`

Use this command to replace the working spec of the spec planner with the newest start.

```text
tasker spec-planner write <milestone> --file <path> [--repo <key>]
```

`<milestone>` is the exact initial name of the spec planner, as for `approve`. [Choose the repo](#choose-the-repo) gives
the repo rules. `--file` is required and names a UTF-8 text file with the full new text. A relative path starts at the
current folder.

If `spec/spec.md` is missing, the command makes it. Otherwise it replaces the file with one rename, so a reader sees the
old text or the new text. It changes no other file. If `spec/spec.md` is a link, the command replaces the link with a
regular file and does not change the target of the link.

On success, the command prints one line on stdout and exits with code 0. The line gives the number of the spec planner:

```text
Wrote the working spec of spec planner 1 for codeguru42/tasker "M32 — Initial Planner".
```

On failure, the working spec stays as it was. The command prints the error on stderr and exits with code 1:

- `the file of --file does not exist: <file>`
- `cannot read the file of --file at <file>: <error>`
- `cannot write the working spec at <path>: <error>`

If you omit `--file`, the command also exits with code 1. See also [the shared errors](#errors-of-the-file-commands).

## `tasker spec-planner show-handoff`

Use this command to print the handoff note of the approved spec of a milestone.

```text
tasker spec-planner show-handoff <milestone> [--repo <key>]
```

`<milestone>` is the exact initial name of the spec planner, as for `approve`. [Choose the repo](#choose-the-repo) gives
the repo rules.

The handoff note is the file `spec-planners/final/handoff.md` of the milestone. On success, stdout holds its exact text,
with no added line end. The command exits with code 0.

After a new approval, the command reads the note of the newly approved spec planner. If that spec planner did not write
its note yet, the command fails. It does not print the note of an earlier spec planner.

On failure, the command prints the error on stderr and exits with code 1:

- `the milestone <milestone slug> has no handoff note at <path>`
- `cannot read the handoff note at <path>: <error>`

See also [the shared errors](#errors-of-the-file-commands).

### Errors of the file commands

`show-spec`, `write` and `show-handoff` share these errors with [`approve`](#approval-errors). Each one gives exit code
1 and an empty stdout.

- The repo key is unknown, or tasker cannot find the repo from the Git origin.
- No spec planner has the exact initial name. The command then makes no role database.
- The newest start for the milestone slug has a different initial name. The error gives both names.
- tasker cannot open or read the role database.
- [The change from `planner.db`](#the-change-from-plannerdb) or [the layout migration](#the-layout-migration) fails.
