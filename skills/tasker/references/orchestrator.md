---
name: orchestrator
description: Load this reference when you start or hand off an orchestrator with tasker.
---

## `tasker orchestrator`

An orchestrator is the session that runs the tickets of one milestone or of one ticket set. A ticket set is a list of
issues. The docs of the orchestrator call it a set scope. Use `tasker orchestrator start` to start the session in a new
herdr tab. This command changes no task state. In a handoff, use
[`tasker orchestrator handoff`](#tasker-orchestrator-handoff) to start the new session.

An orchestrator prints its report with [`tasker orchestrator report`](report.md#tasker-orchestrator-report).

```text
tasker orchestrator start <initial name> [--repo <key>] [--report-to <pane id>] [<override options>]
tasker orchestrator start <initial name> --issues <key> <key> [--repo <key>] [--report-to <pane id>] [<override options>]
```

[The override options](#the-override-options) change the provider, the model and the other values of the new session.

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

A session with the provider `codex` gives itself this name with
[the name step](../../../docs/sessions.md#the-name-step-of-a-codex-session), which runs
[`tasker name-codex-session`](name-codex-session.md#tasker-name-codex-session).
[The seam of a provider](../../../docs/config.md#the-seam-of-a-provider) gives the start command of Codex and its
permission flag.

## The override options

`tasker orchestrator start` and `tasker orchestrator handoff` take `--provider`, `--model`, `--effort`, `--config` and
`--subagents`. At a start, they go on top of the entry `orchestrator`. At a handoff, they go on top of the stored
values. [The override options](ticket-planner.md#the-override-options) of the ticket planner reference gives their
values, their rules and their errors for each role.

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
  command again. With the provider `codex` and the error `timeout` or `agent_name_not_found`, the check
  `herdr agent get <pane id>` decides whether a session runs.
  [The start of a herdr session](../../../docs/sessions.md#the-start-of-a-herdr-session) gives this check.

If the removal fails, tasker also prints `cannot remove the start of the orchestrator from the role database: <error>`.
The stored start then stays.

## `tasker orchestrator handoff`

This command starts a new session of an open orchestrator in a new herdr tab. It works for a milestone and for a ticket
set. The old orchestrator writes its handoff file and then runs the command.
[The start of the new orchestrator](../../../docs/dev/orchestrator/handoff-orchestrator.md#the-start-of-the-new-orchestrator)
gives the steps of the old orchestrator.

```text
tasker orchestrator handoff <initial name> <file> [--repo <key>] [--report-to <workspace:pane>] [<override options>]
```

For example:

```sh
tasker orchestrator handoff "M31 — Orchestrator" <orchestrator folder>/handoffs/2.md --repo codeguru42/tasker --report-to "$HERDR_PANE_ID"
```

The command needs both arguments:

- `<initial name>`: the initial name of the milestone or of the ticket set. Each name with the same name slug works.
- `<file>`: the handoff file. Its name is `<number>.md`, with a number from 1 and no leading zero, for example `2.md`.
  tasker reads the file only to make sure that it exists and is readable.

The options `--repo` and `--report-to` have the same rules as for [`tasker orchestrator start`](#tasker-orchestrator).
[The override options](ticket-planner.md#the-override-options) change the values of the new session. Run the command in
a herdr pane, in the top folder of the local clone.

### The start values of the handoff

tasker takes the start values of the newest session of the orchestrator from the role database. The stored values take
the place of the role entry. Each override then replaces a stored value.

If one of the columns `provider`, `model`, `effort`, `config` and `subagents` of the newest session is NULL, tasker uses
the role entry for all values. It does not look at an older session.

The entries `orchestrator` and `question` of [`sessions`](../../../docs/config.md#sessions) must exist also with stored
values. In the start prompt, `subagent_overrides` is never `null`, because it gives each subagent entry of the start
values.

### The own name of the new session

The session name and the label of the tab are the own name of the newest session, for example `orchestrator-m31`. The
role database holds it, so a closed milestone or a new milestone title does not change it. The herdr agent name is the
own name with the number of the file at its end, for example `orchestrator-m31-2`. It has at most 32 characters, so
tasker cuts a long own name before the number.

An older version of tasker stored no own name. For such a row, tasker finds the name in this way:

- In a Jira repo, the name is `orchestrator-<slug>`.
- In a GitHub repo, tasker searches the open and the closed milestones with the name slug. The first word of the title
  gives the name, as in [What a start does](#what-a-start-does).
- If no milestone matches, the name is `orchestrator-<slug>`.

This search has two limits:

- If a ticket set has the same name slug as a milestone, tasker uses the name of the milestone.
- If the milestone got a new title after the start, no milestone matches. tasker then uses the name slug.

### The steps of the handoff

The command does these steps in this order. If a step fails, the command stops.

1. It makes sure that the file has the correct name and is readable. It also makes sure that the JSON of the options is
   correct.
2. It reads the configuration and makes sure that both entries exist. Then it opens the role database.
   [The change from `planner.db`](spec-planner.md#the-change-from-plannerdb) and
   [the layout migration](spec-planner.md#the-layout-migration) run at this step.
3. It looks for an open orchestrator with the name slug.
4. It finds the own name.
5. It finds the start values and makes sure that they fit together.
6. It opens the new tab.
7. It adds the new session to the orchestrator in the role database. The row has the tab, the pane, the report pane, the
   own name and the start values.
8. It starts the session in the new pane.

The command makes no folder and no milestone. The old session, its tab and its row in the role database stay.

### The output of the handoff

After a good start, tasker prints the same two lines as in [Output](#output) and exits with code 0.

### Errors of the handoff

On failure, tasker prints the error on stderr and exits with code 1. These errors stop the command before it opens a
tab:

- `error: missing required argument 'file'`: you gave no handoff file.
- `the name of the handoff file must be <number>.md, with a number from 1 and no leading zero: "<value>"`: for example,
  the file has a date as its name.
- `the handoff file <path> does not exist`: `<path>` is the absolute path.
- `cannot read the handoff file <path>: <error>`: for example, the path names a folder.
- `no open orchestrator has the name slug <slug>`: the role database has no orchestrator for the slug, or the
  orchestrator ended.
- `more than one milestone has the slug <slug>: "<title>" (<state>), ...`: the newest session has no own name, and the
  titles start with different words.
- An error of the read of the milestones, also only for a session with no own name.

If the file and the JSON of an option both have a problem, tasker prints both problems in one run.

The errors of `--report-to`, `HERDR_PANE_ID`, `--repo`, the initial name, the role database and a missing entry are the
same as in [Errors](#errors). The errors of the values are the same as at a start. Stored values can also cause them.

If the tab does not open, the role database does not change. If tasker cannot store the new session, it prints the error
and the IDs of the open tab. No session runs in this tab.

A start error prints the same parts as in [Start errors](#start-errors). The error code decides what stays:

- If the code is `agent_name_taken`, no new session runs. tasker removes only the new session from the role database.
- After each other start error, a session can run, so the new session stays in the role database.

If the removal fails, tasker also prints `cannot remove the new session from the role database: <error>`. The new
session then stays in the role database.

## Limits

- The command does not refuse a second start of an orchestrator. Only the code `agent_name_taken` and
  [the start checks](../../../docs/orchestrator.md#the-start-checks) of the new session stop two sessions with one name.
- `tasker orchestrator start` uses the values of the configuration, also when an orchestrator with stored values is
  open. The next handoff then uses the values of this start.
- An orchestrator with no row in the role database cannot use `tasker orchestrator handoff`.
