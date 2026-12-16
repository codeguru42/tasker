---
name: plan-spec
description: Load this reference when you start or resume a spec planner with tasker.
---

## `tasker plan-spec`

Use `tasker plan-spec start` to start or resume a session that builds a milestone spec with you. This command does not
need an issue key or change a task state.

```text
tasker plan-spec start <initial name> [--repo <key>] [--new-tab] [--report-to <workspace:pane>]
```

Use the exact initial name again to resume a running planner. The command keeps its planner number. After a planner
ends, the next start uses the next number and copies its approved spec files into the new folder.

## Choose the repo

If you pass `--repo <key>`, tasker uses that configured repo. An unknown key is an error. If you omit `--repo`, tasker
reads the `origin` URL of the current Git folder. Tasker uses the repo whose configured remote exactly matches that URL.
If Git cannot read the URL, no repo matches, or several repos match, the command exits with code 1. The error gives the
reason and tells you to pass `--repo <key>`.

## Start in the current terminal

Run the command in a herdr pane. Tasker needs its `HERDR_PANE_ID` value to name the current workspace. For example:

```sh
tasker plan-spec start "M32 — Initial Planner" --repo tasker
```

Tasker starts the configured session kind in your current terminal. It uses the configured
`sessions.models.spec-planner` entry when one exists. Tasker waits for the session to end and returns its exit code.
When the session exits with an error or a signal, tasker reports it on stderr.

The terminal sends SIGINT to tasker and its child. Tasker waits while the child handles SIGINT. If tasker receives
SIGTERM, it sends SIGTERM to the child and waits for it to end.

Use `--new-tab` when your shell tool has no terminal.

## Start in a new tab

Use `--new-tab` to open a tab in the workspace of your current herdr pane. Tasker starts the session in the new pane. On
success, it prints the tab and pane IDs. If tab creation fails, tasker prints the error and exits with code 1.

If Herdr reports a known start error, tasker prints the error, screen text, and both IDs. The message says that the
session can still run in the new pane. Look at that pane before you retry the command. If session start fails in another
way, tasker prints the error and both IDs, then exits with code 1. The new tab and planner record stay in place after a
start failure.

The `--report-to <workspace:pane>` option gives the planner a pane for reports. Pass a workspace and pane ID separated
by one colon, with no spaces. For planner 2 or later, pass your own `$HERDR_PANE_ID` as `--report-to`.

The session name is `spec-planner-<planner slug>`. See
[the session naming rule](../../../docs/sessions.md#the-read-of-the-own-name). Run `tasker plan-spec start --help` for
the full option list.
