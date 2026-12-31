---
name: orchestrator
description: Load this reference when you start an orchestrator with tasker.
---

## `tasker orchestrator`

An orchestrator is the session that runs the tickets of one milestone or of one ticket set. A ticket set is a list of
issues. The docs of the orchestrator call it a set scope. Use `tasker orchestrator start` to start the session in a new
herdr tab. This command changes no task state.

An orchestrator prints its report with [`tasker orchestrator report`](report.md#tasker-orchestrator-report).

```text
tasker orchestrator start <initial name> [--repo <key>] [--report-to <pane id>] [<override options>]
tasker orchestrator start <initial name> --issues <key> <key> [--repo <key>] [--report-to <pane id>] [<override options>]
```

[The override options](#the-override-options) change the provider, the model and the other values for one start.

The first form starts an orchestrator for a milestone. The initial name gives the name slug: the name in lower case,
with one `-` for each run of other characters. For example, `M31 — Orchestrator` gives `m31-orchestrator`.

The second form starts an orchestrator for a ticket set. Put the initial name before `--issues`, because `--issues`
takes each word after it.

```sh
tasker orchestrator start "M31 — Orchestrator" --repo codeguru42/tasker
tasker orchestrator start "Docs fix" --issues codeguru42/tasker#756 codeguru42/tasker#522
```

Run the command in a herdr pane, in the top folder of the local clone. tasker requires `HERDR_PANE_ID` in the form
`<workspace>:<pane>`. It opens the new tab in this workspace and with the current folder.

[Choose the repo](spec-planner.md#choose-the-repo) gives the rules for `--repo`. `--report-to <pane id>` names the pane
that gets one ack from the orchestrator. Without this option, the session sends no ack.

## What a start does

The start does these steps in this order. If a step fails, the command stops.

1. It makes sure that the entries `orchestrator` and `question` of [`sessions`](../../../docs/config.md#sessions) exist.
   Then it opens the role database. [The change from `planner.db`](spec-planner.md#the-change-from-plannerdb) and
   [the layout migration](spec-planner.md#the-layout-migration) run at this step.
2. For a milestone, it finds the milestone in the issue tracker.
3. It makes the missing folders of the orchestrator and its question state file. It keeps each file that exists. See
   [the data-root folders](../../../docs/dev/code/data-root.md#folders) for the paths.
4. It opens the new tab.
5. It stores the start in the role database, with the tab, the pane, the report pane and the start values.
6. It starts the session in the new pane.

The session name and the label of the tab are `orchestrator-<word>`. For a milestone, the word is the first word of its
title in lower case, for example `orchestrator-m31`. For a ticket set, it is the name slug, for example
`orchestrator-docs-fix`. The session uses the values of `sessions.orchestrator`, with the override options on top.

## The override options

`tasker orchestrator start` takes `--provider`, `--model`, `--effort`, `--config` and `--subagents`. They apply to the
entry `orchestrator`. [The override options](ticket-planner.md#the-override-options) of the ticket planner reference
gives their values, their rules and their errors for each role.

A handoff takes none of these options, as [Limits](#limits) says.

## The tickets

For a milestone, the tickets are its open issues on GitHub. A milestone matches as
[The milestone](ticket-planner.md#the-milestone) of the ticket planner says. This command never makes a milestone. If no
open milestone matches, the command stops. A Jira repo has no milestones, so the first form stops for it.

For a ticket set, the tickets are the keys of `--issues`. tasker puts them in the start prompt and stores them nowhere.
It does not make sure that the issues exist.

## Output

After a good start, tasker prints the same two lines as [the start of a ticket planner](ticket-planner.md#output) and
exits with code 0.

## Errors

On failure, tasker prints the error on stderr and exits with code 1. These errors stop the command before it makes a
folder or a tab:

- The errors of [the override options](#the-override-options).
- The errors of `--report-to`, `HERDR_PANE_ID`, `--repo` and the initial name, as [Errors](ticket-planner.md#errors) of
  the ticket planner gives them.
- `repos.<key>.sessions.<role> is missing: add this entry to the configuration file`: `<role>` is `orchestrator` or
  `question`. tasker prints one line for each missing entry.
- `no milestone has the slug <slug>`: make the milestone first, or correct the initial name.
- `the milestone "<title>" is closed`: the only milestone that matches is closed.
- `more than one milestone has the slug <slug>: "<title>" (<state>), ...`: the list names each milestone that matches.
- An error of the role database or of the read of the milestones.

If the tab does not open, the folders stay and tasker stores no start. If tasker cannot store the start, it prints the
error and the IDs of the open tab. No session runs in this tab.

## Start errors

[Start errors](ticket-planner.md#start-errors) of the ticket planner gives the printed parts. The new tab and the
folders stay. The error code decides what stays in the role database:

- If the code is `agent_name_taken`, no session runs. tasker removes the start that it stored. Older starts of the
  orchestrator stay.
- After each other start error, a session can run, so the stored start stays. Look at the pane before you run the
  command again.

If the removal fails, tasker also prints `cannot remove the start of the orchestrator from the role database: <error>`.
The stored start then stays.

## Limits

- The command does not refuse a second start of an orchestrator. Only the code `agent_name_taken` and
  [the start checks](../../../docs/orchestrator.md#the-start-checks) of the new session stop two sessions with one name.
- A handoff does not use this command, so the new session has no override and tasker stores no start and no start
  values. The old orchestrator starts the new one with the values of the configuration. After a handoff, the role
  database still names the tab of the last start with the command.
