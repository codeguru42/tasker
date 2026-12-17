---
name: plan-spec
description: Load this reference when you start or resume a spec planner with tasker.
---

## `tasker plan-spec`

Use `tasker plan-spec start` to start or resume a session that builds a milestone spec with you. This command needs no
issue key and changes no task state.

```text
tasker plan-spec start <initial name> [--repo <key>] [--new-tab] [--report-to <workspace:pane>]
```

Use the exact initial name again to resume a running planner. The planner keeps its number. After it ends, the next
start uses the next number and copies its approved spec files into the new folder.

## Choose the repo

If you pass `--repo <key>`, tasker uses that configured repo. If you omit `--repo`, tasker reads the current Git
folder's `origin` URL. It selects the repo whose configured remote matches that URL exactly.

## Where to run it

Run both start paths in a herdr pane. tasker requires `HERDR_PANE_ID` in the form `<workspace>:<pane>`. tasker checks
only this form. A well-formed ID can pass after its pane closes.

A session starts a spec planner only with `--new-tab`. Without `--new-tab`, tasker starts the planner in its own
terminal. A session's shell tool has no terminal.

## Start in the current terminal

For example, run this command in a herdr pane:

```sh
tasker plan-spec start "M32 — Initial Planner" --repo codeguru42/tasker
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

The session name is `spec-planner-<planner slug>`. See
[the session naming rule](../../../docs/sessions.md#the-read-of-the-own-name). Run `tasker plan-spec start --help` for
the full option list.

## Errors

Each listed failure exits with code 1 before tasker starts a session.

- `--report-to` needs a workspace and pane ID separated by one colon, with no spaces.
- `--repo <key>` must name a configured repo. An unknown key gives `repo key not found: <key>`.
- Without `--repo`, tasker must read the current Git origin and find exactly one matching repo. Pass `--repo <key>` if
  it cannot.
- The initial name must contain an ASCII letter or digit.
- `HERDR_PANE_ID` must be set and have the form `<workspace>:<pane>`.
- The planner database must be readable.
- After a planner ends, tasker must be able to read its approved spec.
