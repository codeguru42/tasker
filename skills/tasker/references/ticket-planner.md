---
name: ticket-planner
description: Load this reference when you start the ticket planner of a milestone with tasker.
---

## `tasker ticket-planner`

A ticket planner is the session that plans the tickets of one milestone from its approved spec. Use
`tasker ticket-planner start` to start it in a new herdr tab. This command needs no issue key and changes no task state.
This command starts only the first session of a milestone.
[The start of a herdr session](../../../docs/sessions.md#the-start-of-a-herdr-session) gives the start of each later
session.

A ticket planner prints its report with [`tasker ticket-planner report`](report.md#tasker-ticket-planner-report).

```text
tasker ticket-planner start <initial name> [--repo <key>] [--report-to <workspace:pane>]
```

The initial name is the name that you gave to the spec planner, for example `M32 — Initial Planner`. The milestone slug
is the initial name in lower case, with one `-` for each run of other characters. For example, `M32 — Initial Planner`
gives `m32-initial-planner`.

For example, run this command in a herdr pane:

```sh
tasker ticket-planner start "M32 — Initial Planner" --repo codeguru42/tasker
```

Run the start in a herdr pane, in the folder where the session must work. tasker requires `HERDR_PANE_ID` in the form
`<workspace>:<pane>`. It opens the new tab in this workspace and with the current folder.

[Choose the repo](spec-planner.md#choose-the-repo) gives the rules for `--repo`. The option
`--report-to <workspace:pane>` names the pane that gets the ack. The ack is one message that says that the ticket
planner started. Without this option, the session sends no ack.

## What a start does

The start does these steps in this order. If a step fails, the command stops.

1. It opens the role database. [The change from `planner.db`](spec-planner.md#the-change-from-plannerdb) and
   [the layout migration](spec-planner.md#the-layout-migration) run at this step.
2. It makes sure that the milestone has an approved spec and has no ticket planner.
3. It finds or makes the milestone in the issue tracker.
4. It makes the missing folders of the ticket planner and its question state file. It keeps each file that exists. See
   [the data-root folders](../../../docs/dev/code/data-root.md#folders) for the paths.
5. It opens the new tab.
6. It stores the ticket planner in the role database, with the tab, the pane and the report pane.
7. It starts the session in the new pane.

The session name and the label of the tab are `ticket-planner-<milestone slug>`. The session has the kind of
`sessions.kind`. It uses the model and the effort of `sessions.models.planner` when present.

## The milestone

tasker reads the open and the closed milestones of the GitHub project. A milestone matches if its title gives the
milestone slug of the initial name. For example, `m32: initial planner` matches the initial name
`M32 — Initial Planner`.

- If no milestone matches, tasker makes one. Its title is the initial name, and it has no description.
- If one open milestone matches, tasker uses it and does not change it.
- If one closed milestone matches, or more than one milestone matches, the command stops.

The start prompt gives the exact title of the milestone to the session. A Jira repo has no milestones, so the command
stops for it.

## Output

After a good start, tasker prints the IDs of the new tab on stdout and exits with code 0:

```text
tab: <tab id>
pane: <pane id>
```

## Errors

On failure, tasker prints the error on stderr and exits with code 1.

These errors stop the command before it makes a milestone, a folder of the ticket planner or a tab:

- `--report-to must be a workspace:pane ID: <value>`: the value does not have the form `<workspace>:<pane>`.
- `HERDR_PANE_ID must be a workspace:pane ID: <value>`: you ran the command outside a herdr pane.
- `repo key not found: <key>`: `--repo` names no configured repo.
- `cannot make a path slug from "<initial name>"`: the initial name has no ASCII letter and no digit.
- `the milestone <slug> has no approved spec at <path>`: approve the spec first with
  [`tasker spec-planner approve`](spec-planner.md#tasker-spec-planner-approve).
- `cannot read the approved spec at <path>: <error>`: the file of the approved spec exists, but tasker cannot read it.
- `the milestone <slug> already has an open ticket planner in tab <tab id>`: use the session in this tab. If that
  session ended, start a later session with the steps of
  [The start of a herdr session](../../../docs/sessions.md#the-start-of-a-herdr-session).
- `the milestone <slug> already has an open ticket planner, but the role database has no tab for it`: the role database
  is damaged.
- `the ticket planner of the milestone <slug> ended`: tasker starts no second ticket planner for a milestone.
- `the milestone "<title>" is closed`: the only milestone that matches is closed.
- `more than one milestone has the slug <slug>: "<title>" (<state>), ...`: the list names each milestone that matches.
- `the jira tracker has no milestones`: the repo has a Jira tracker.

An error of the role database or of the read of the milestones also stops the command at this point.

If tasker cannot make the milestone, it makes no folder and no tab. GitHub can make the milestone although tasker
reports an error. The next start then finds this milestone and uses it.

If the tab does not open, the milestone and the folders stay. tasker stores no ticket planner, so you can run the
command again.

If tasker cannot store the ticket planner, it prints the error and the IDs of the open tab. No session runs in this tab.

## Start errors

A start error is an error of `herdr agent start` in the new tab. After each start error, tasker prints these parts on
stderr:

- The start error, with its code if it has one
- The tab ID and the pane ID
- The sentence `The session can still run in pane <pane id>.`

The new tab stays open. The error code decides what stays in the role database:

- If the code is `agent_name_taken`, no session runs. tasker removes the stored ticket planner, and you can run the
  command again. The herdr agent name is the first 32 characters of the session name. Two milestones with the same first
  characters can thus have the same agent name.
- After each other start error, for example `timeout`, `agent_name_not_found` or an error with no code, a session can
  run. The stored ticket planner stays. A second start then stops with the error of an open ticket planner. No command
  removes this ticket planner from the role database.

If the removal fails, tasker also prints `cannot remove the ticket planner from the role database: <error>`. The stored
ticket planner then stays.
