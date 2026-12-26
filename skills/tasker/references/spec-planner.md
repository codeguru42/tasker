---
name: spec-planner
description: Load this reference when you start, resume, end, or approve a spec planner with tasker.
---

## `tasker spec-planner`

Use `tasker spec-planner start` to start or resume a spec planner. This command needs no issue key and changes no task
state. You can also print its start prompt for the current session with `--no-session`. See the
[planner request](../SKILL.md#run-a-command) in the tasker skill.

```text
tasker spec-planner start <initial name> [--repo <key>] [--new-tab] [--no-session] [--report-to <workspace:pane>]
```

Use the exact initial name again to resume a running planner. The planner keeps its number. After you end its work, the
next start uses the next number and copies its approved spec files into the new folder.

Each start makes the missing folders of the planner. If the question state file is missing, the start also makes one
with no question. A start keeps the question state file and the decision files that exist. See
[the data-root folders](../../../docs/dev/code/data-root.md#folders) for the paths.

## End a spec planner

Use this command when no session will continue any part of the spec planner's work:

```text
tasker spec-planner end <initial name> [--repo <key>]
```

End marks the newest planner for that exact initial name as ended. It prints one line with the repo key, initial name,
and planner number. It needs no herdr pane, starts no session, closes no tab, and changes no task state. A name miss can
create an empty planner database.

Choose the repo as described in [Choose the repo](#choose-the-repo). See [the start behavior](#tasker-spec-planner) for
what the next start does after End.

End exits with code 1 in these cases:

- `--repo <key>` names no configured repo. The error is `repo key not found: <key>`.
- Without `--repo`, tasker cannot read the Git origin or find exactly one matching configured repo.
- No planner exists for the exact repo and initial name.
- The newest planner is already ended.
- The planner database cannot be read.
- [The layout migration](#the-layout-migration) fails.

## The layout migration

The three commands first run the missing layout steps when they open the planner database. A layout step moves old
planner files to their new paths. If this passes, tasker prints nothing about it. If a step cannot finish, tasker prints
the error on stderr and exits with code 1. The command then does no work of its own.

tasker prints one line for each problem that it finds before the moves of a step. It then moves no file of that step.

- `conflict: "<source>" to "<target>": <reason>`: tasker cannot put the file at its new path. The reason names the
  cause.
- `cannot read "<path>": <error>`: tasker cannot read a file or folder.
- `invalid move: "<from>" to "<to>": <reason>` or `invalid moves: ...`: the paths of a step do not fit each other.
- `step <n> failed: <error>`: tasker cannot list the files of step `<n>`.

These errors can also occur:

- `cannot move "<source>" to "<target>": <error>`: one move failed. The files that moved before it stay at their new
  paths.
- `another process blocks the layout migration or the database: <error>`: another process holds the database, and the
  wait of tasker ended at its limit.

After you remove the cause, run the same command again. tasker goes on with the files that did not move.

## Choose the repo

If you pass `--repo <key>`, tasker uses that configured repo. If you omit `--repo`, tasker reads the current Git
folder's `origin` URL. It selects the repo whose configured remote matches that URL exactly.

## Where to run it

Run every start in a herdr pane. tasker requires `HERDR_PANE_ID` in the form `<workspace>:<pane>`, including when you
pass `--report-to` or `--no-session`. tasker checks only this form. A well-formed ID can pass after its pane closes.

By default, tasker starts the configured session kind in the current terminal. With `--new-tab`, tasker starts the
session in a new herdr tab. With `--no-session`, tasker starts no session and prints the filled start prompt on stdout.
The prompt is the complete stdout result. The current session can use it to start spec planner role work.

Pass `--no-session` before or after the initial name. Commander also accepts `--repo` and `--report-to` in their
space-separated and equals forms. Help flags print help without starting a planner. Missing arguments and unknown flags
follow Commander’s normal errors.

For `--no-session`, tasker still loads and validates the full configuration. This start does not use the configured
session kind or spec planner model. Tasker validates the repo and pane ID, prepares the planner folder, and inserts a
planner record. The record has null tab and pane IDs. Its parent pane ID is the value of `--report-to`, or null when you
omit that option. Tasker closes the store before it prints the prompt. If it cannot insert the record, stdout stays
empty.

## Start in the current terminal

For example, run this command in a herdr pane:

```sh
tasker spec-planner start "M32 — Initial Planner" --repo codeguru42/tasker
```

tasker starts the configured session kind. It uses `sessions.models.spec-planner` when present. tasker waits for the
session to end and returns its exit code. It reports session errors and signals on stderr.

The terminal sends SIGINT to tasker and its child. tasker waits while the child handles SIGINT. If tasker receives
SIGTERM, it sends SIGTERM to the child and waits for it to end.

## Start in a new tab

`--new-tab` opens a tab in the workspace of your current herdr pane. tasker starts the session in the new pane. On
success, it prints the tab and pane IDs. If tab creation fails, tasker prints the error and exits with code 1.

If herdr reports a known start error, tasker prints the error, screen text, and both IDs. The message says that the
session can still run in the new pane. Look at that pane before you retry the command. If session start fails in another
way, tasker prints the error and both IDs, then exits with code 1. The new tab and planner record stay in place after a
start failure.

The `--report-to <workspace:pane>` option gives the planner a pane for reports. For planner 2 or later, pass your own
`$HERDR_PANE_ID` as `--report-to`.

The session name is `spec-planner-<milestone slug>`. The milestone slug is the initial name in lower case, with one `-`
for each run of other characters. For example, `M32 — Initial Planner` gives `m32-initial-planner`. See
[the session naming rule](../../../docs/sessions.md#the-read-of-the-own-name). Run `tasker spec-planner start --help`
for the full option list.

## Errors

Each listed failure exits with code 1 before tasker starts a session.

- `--report-to` needs a workspace and pane ID separated by one colon, with no spaces.
- `--repo <key>` must name a configured repo. An unknown key gives `repo key not found: <key>`.
- Without `--repo`, tasker must read the current Git origin and find exactly one matching repo. Pass `--repo <key>` if
  it cannot.
- The initial name must contain an ASCII letter or digit.
- `HERDR_PANE_ID` must be set and have the form `<workspace>:<pane>`.
- The planner database must be readable.
- [The layout migration](#the-layout-migration) must pass.
- After a planner ends, tasker must be able to read its approved spec.
- tasker must be able to make each missing folder of the planner and its question state file.

## `tasker spec-planner approve`

Use this command to record approval of a running spec planner’s spec. Give the exact initial name that you used to start
the planner.

```text
tasker spec-planner approve <initial name> [--repo <key>]
```

[Choose the repo](#choose-the-repo) gives the repo rules for both commands. The approval command needs no issue key or
herdr pane.

tasker records the approval in the newest record for the repo and milestone slug. It then points `spec-planners/final`
at that planner’s numbered `final/` folder. A later approval points the link again. See
[the data-root layout](../../../docs/dev/code/data-root.md#folders).

On success, tasker prints `approved spec: <link path>` on stdout and exits with code 0.

### Approval errors

On failure, tasker prints the error on stderr and exits with code 1.

- If the repo key is unknown, tasker prints `repo key not found: <key>`.
- If tasker fails to read the Git origin or find a unique exact match, it tells you to pass `--repo <key>`.
- If no record matches the exact initial name, tasker reports the repo key and the given name.
- If the newest record for the milestone slug has a different initial name, tasker reports the repo key, milestone slug,
  and both names. It records no approval and leaves the link as it was.
- If the planner has ended, tasker reports the repo key, milestone slug, and end of the work.
- If tasker fails to open, read, or write the planner database, it prints the database error.
- If [the layout migration](#the-layout-migration) fails, tasker prints its error. It records no approval.
- If the link step fails, tasker prints `cannot update approved spec link at <link path>: <cause>`. The approval stays
  in the record. A retry records a new approval and tries to update the link again.
