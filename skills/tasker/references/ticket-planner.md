---
name: ticket-planner
description: To start, name, hand off or end a ticket planner, or to print its data or its proposal files with tasker, load this reference.
---

## `tasker ticket-planner`

A ticket planner is the session that plans the tickets of one milestone from its approved spec, or one request with no
milestone. Use `tasker ticket-planner start` to start it in a new herdr tab. This command needs no issue key and changes
no task state.

Without `--handoff`, this command starts the first session of a run. With an initial name, this start is for the
milestone planner. [The run of a ticket planner](#the-run-of-a-ticket-planner) gives the condition for a new run.
Without an initial name, it starts a ticket set planner, as [Start with no initial name](#start-with-no-initial-name)
says.

With `--handoff`, it starts a new session of the open ticket planner. This option is for an open ticket planner of each
kind. [The start of a herdr session](../../../docs/sessions.md#the-start-of-a-herdr-session) gives the start of each
other later session, for example after a crash.

A ticket planner prints its report with [`tasker ticket-planner report`](report.md#tasker-ticket-planner-report).

```text
tasker ticket-planner start [initial name] [--repo <key>] [--report-to <workspace:pane>] [--handoff <file>] [<override options>]
```

[The override options](#the-override-options) change the provider, the model and the other values of the new session.
Each form of the start takes them: a start with an initial name, a start with `--handoff` and a start with no initial
name. [`tasker ticket-planner handoff`](#tasker-ticket-planner-handoff) also takes them.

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

A start with an initial name and without `--handoff` does these steps in this order.
[Start after a handoff](#start-after-a-handoff) and [Start with no initial name](#start-with-no-initial-name) give the
other starts. If a step fails, the command stops.

1. It makes sure that the entries `ticket-planner` and `question` of [`sessions`](../../../docs/config.md#sessions)
   exist. Then it opens the role database. [The change from `planner.db`](spec-planner.md#the-change-from-plannerdb) and
   [the layout migration](spec-planner.md#the-layout-migration) run at this step.
2. It makes sure that the milestone has an approved spec. It also makes sure that the milestone has no ticket planner,
   or that its last ticket planner had a forced end.
3. It finds or makes the milestone in the issue tracker.
4. It makes the missing folders of the run and its question state file. It keeps each file that exists and changes
   nothing in the folder of another run. See [the data-root folders](../../../docs/dev/code/data-root.md#folders) for
   the paths.
5. It opens the new tab.
6. It stores the ticket planner in the role database, with the tab, the pane, the report pane and the start values.
7. It starts the session in the new pane.

The session name and the label of the tab are `ticket-planner-<milestone slug>`. The session uses the values of
`sessions.ticket-planner`, with [the override options](#the-override-options) on top.

## The override options

This section gives the rules of the override options for `tasker orchestrator start`, `tasker ticket-planner start`,
`tasker ticket-planner handoff` and `tasker spec-planner start`. In this section, `<role>` is the role of the command:
`orchestrator`, `ticket-planner` or `spec-planner`.

These options change the values of the entry `<role>` for the new session. They do not change the configuration file. A
later handoff of a ticket planner keeps an override. [The start values of the handoff](#the-start-values-of-the-handoff)
gives the source of the values. For each other role, an override holds only for one start.

- `--provider <provider>`: the provider of the session and its subagents, `claude` or `pi`.
- `--model <model>`: the model of the session.
- `--effort <effort>`: the effort of the session, `low`, `medium`, `high`, `xhigh` or `max`.
- `--config <json>`: a JSON object. Its keys go on top of the `config` of the entry, and `null` as a value removes the
  key. If the provider changes, the keys are the whole new `config`. tasker tests and stores the config, but it has no
  effect on the session yet. [`sessions`](../../../docs/config.md#sessions) gives the keys.
- `--subagents <json>`: a JSON object in the shape of the key `subagents` of the entry. It can name only some subagents.
  Each value that it does not give stays.

The option `--provider` is not the flag `--provider` of pi, which takes the upstream. A new provider needs a fitting
model for the session and for each subagent. If the role has the subagent `issue-planner`, this also holds for the
subagents of `issue-planner`. If the old `config` does not fit the new provider, also give `--config '{}'`.

For example, this value of `--subagents` changes only the effort of the write subagent:

```text
--subagents '{"write": {"effort": "high"}}'
```

The start prompt of a start command gives the values of `--subagents` in the field `subagent_overrides`. The session
puts them on top of the configuration at each subagent start, as
[The overrides of a start](../../../docs/sessions.md#the-overrides-of-a-start) says.

tasker stores the start values and the session ID of the session in the role database.
[The role database](../../../docs/dev/code/data-root.md#the-role-database) gives the columns. Two starts store less:

- The start of a ticket planner in [Start with no initial name](#start-with-no-initial-name).
- The start of a spec planner with `--no-session`, as
  [the options of a spec planner](spec-planner.md#the-override-options) says.

Each of these errors stops the command with exit code 1, before it makes a milestone, a folder, a tab or a row:

- `--config is not valid JSON: <error>`
- `--config must be a JSON object`
- `--subagents is not valid JSON: <error>`
- `--subagents must be a JSON object`
- `the start values of the role <role> are not valid:`: the values do not fit together. One line for each problem
  follows, in the form `  - <problem>`.

An unknown provider or an unknown effort gives an error that lists the allowed values.

## The run of a ticket planner

A run is the work of one ticket planner from its start to its end. A handoff continues the run. Only a forced end lets
the milestone get a new run. [The end with no check](#the-end-with-no-check) gives this end.

Each run has a number and its own folder `ticket-planner/<run number>/`. The number is for one repo and one milestone
slug. It is 1 more than the highest run number. If there is no run, the number is 1. A ticket set planner also counts.
For example, run 1 has a forced end. The next start then makes run 2 with the folder `ticket-planner/2/`.

The start prompt gives the folder of the run and the folder of each older run. The new ticket planner continues the open
work of the older runs, as [A new run after a forced end](../../../docs/dev/planner.md#a-new-run-after-a-forced-end)
says.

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

On failure, tasker prints the error on stderr and exits with code 1. This section is about a start with an initial name
and without `--handoff`.

These errors stop the command before it makes a milestone, a folder of the ticket planner or a tab. The errors of
[the override options](#the-override-options) do the same.

- `--report-to must be a workspace:pane ID: <value>`: the value does not have the form `<workspace>:<pane>`.
- `HERDR_PANE_ID must be a workspace:pane ID: <value>`: you ran the command outside a herdr pane.
- `repo key not found: <key>`: `--repo` names no configured repo.
- `repos.<key>.sessions.<role> is missing: add this entry to the configuration file`: `<role>` is `ticket-planner` or
  `question`. tasker prints one line for each missing entry. No start of a ticket planner needs the entry
  `orchestrator`.
- `cannot make a path slug from "<initial name>"`: the initial name has no ASCII letter and no digit.
- `the milestone <slug> has no approved spec at <path>`: approve the spec first with
  [`tasker spec-planner approve`](spec-planner.md#tasker-spec-planner-approve).
- `cannot read the approved spec at <path>: <error>`: the file of the approved spec exists, but tasker cannot read it.
- `the milestone <slug> already has an open ticket planner in tab <tab id>`: use the session in this tab. For a handoff
  of that session, use `--handoff`. If that session ended, start a later session with the steps of
  [The start of a herdr session](../../../docs/sessions.md#the-start-of-a-herdr-session). If no session will continue
  the work, end the ticket planner with [`tasker ticket-planner end`](#tasker-ticket-planner-end).
- `the milestone <slug> already has an open ticket planner, but the role database has no tab for it`: the role database
  is damaged.
- `the ticket planner of the milestone <slug> ended`: `tasker ticket-planner end` ended it with no `--force`. tasker
  then starts no new run for the milestone.
- `the milestone "<title>" is closed`: the only milestone that matches is closed.
- `more than one milestone has the slug <slug>: "<title>" (<state>), ...`: the list names each milestone that matches.
- `the jira tracker has no milestones`: the repo has a Jira tracker.

An error of the role database or of the read of the milestones also stops the command at this point.

If tasker cannot make the milestone, it makes no folder and no tab. GitHub can make the milestone although tasker
reports an error. The next start then finds this milestone and uses it.

If the tab does not open, the milestone and the folders stay. tasker stores no ticket planner, so you can run the
command again. The next start gets the same run number and uses the same folder.

If tasker cannot store the ticket planner, it prints the error and the IDs of the open tab. No session runs in this tab.

## Start errors

A start error is an error of `herdr agent start` in the new tab. After each start error, tasker prints these parts on
stderr:

- The start error, with its code if it has one
- The tab ID and the pane ID
- The sentence `The session can still run in pane <pane id>.`

The new tab stays open. For a start with an initial name and without `--handoff`, the error code decides what stays in
the role database:

- If the code is `agent_name_taken`, no session runs. tasker removes the stored ticket planner, and you can run the
  command again. The herdr agent name is the first 32 characters of the session name. Two milestones with the same first
  characters can thus have the same agent name.
- After each other start error, for example `timeout`, `agent_name_not_found` or an error with no code, a session can
  run. The stored ticket planner stays. A second start then stops with the error of an open ticket planner. If no
  session runs, end this ticket planner with [`tasker ticket-planner end`](#tasker-ticket-planner-end) and `--force`.
  This also closes the new tab. You can then run the start again, and it makes a new run.

If the removal fails, tasker also prints `cannot remove the ticket planner from the role database: <error>`. The stored
ticket planner then stays.

## Start after a handoff

In a handoff, the old session writes a handoff file. Then it starts the new session with this file:

```sh
tasker ticket-planner start "M36 — Ticket Planner" --repo codeguru42/tasker --handoff <file> --report-to "$HERDR_PANE_ID"
```

For a ticket set planner, use the name that you gave to `tasker ticket-planner name`.

The name of the file must have the form `<date>-<time>-<role>.md`, for example
`2026-12-25-1530-m36-ticket-planner-ticket-planner.md`. The date has the form `YYYY-MM-DD`, and the time has four
digits. tasker does not make sure that the file exists.

The start prompt matches the kind of the open ticket planner. tasker reads the kind from the role database. Each prompt
gives the stored initial name and the absolute paths of the run folder and the handoff file.

- For the milestone planner, the prompt gives `null` for the title of the milestone. The handoff file gives this title.
- For a ticket set planner, the prompt gives no data of a milestone. The new session waits for no request and does not
  run `tasker ticket-planner name`.

The start does these steps in this order. If a step fails, the command stops.

1. It makes sure that the entries `ticket-planner` and `question` exist. Then it opens the role database.
2. It looks for an open ticket planner and an open spec planner with the slug of the name. It continues only with an
   open ticket planner and no open spec planner.
3. It opens the new tab.
4. It adds the new session to the ticket planner in the role database, with the tab, the pane, the report pane and the
   start values.
5. It starts the session in the new pane.

This start needs no approved spec. It sends no request to GitHub, and it makes no milestone, no folder and no file of
the ticket planner. Only [the layout migration](spec-planner.md#the-layout-migration) at step 1 can read milestones. The
old session, its tab and its row in the role database stay.
[`tasker ticket-planner close-tab`](#tasker-ticket-planner-close-tab) closes the old tab.

The session name and the label of the tab are the same as in the first start. The herdr agent name ends with the time of
the file name, for example `ticket-planner-m36-ticket-p-1530`.
[The herdr agent name in a handoff](../../../docs/sessions.md#the-herdr-agent-name-in-a-handoff) gives the reason. The
output is also the same as in the first start. The values of the new session come from the configuration and from the
override options of this command, so they can differ from the values of the first start. The new session does not get an
override of the old session.

These errors stop the command before it opens a tab. For a ticket set planner, `<slug>` is the name slug.

- `--handoff needs an initial name`: you gave no initial name. Each kind of ticket planner needs it.
- `--handoff must name a file <date>-<time>-<role>.md, for example 2026-12-25-1530-m36-ticket-planner-ticket-planner.md: <value>`:
  the file name has another form. With an initial name, tasker prints this error before each other error.
- `the milestone <slug> has no open ticket planner`: the role database has no ticket planner for the slug, or the ticket
  planner ended.
- `the milestone <slug> has the open spec planner <number>, so its ticket planner cannot hand off`: a second line gives
  the name of the spec planner as `initial name: <initial name>`. Wait until this spec planner ends.

The errors of `--report-to`, `HERDR_PANE_ID`, `--repo`, the initial name and the role database are the same as in
[Errors](#errors). This also holds for the errors of [the override options](#the-override-options) and for the error
`repos.<key>.sessions.<role> is missing: add this entry to the configuration file`.

If the tab does not open, the role database does not change. If tasker cannot store the new session, it prints the error
and the IDs of the open tab. No session runs in this tab.

A start error prints the same parts as in [Start errors](#start-errors). If the code is `agent_name_taken`, no session
runs, and tasker removes only the new session from the role database. A second handoff in the same minute can give this
code. After each other start error, a session can run, so the new session stays in the role database.

If the removal fails, tasker also prints `cannot remove the new session from the role database: <error>`. The new
session then stays in the role database.

## Start with no initial name

This start is for one request of the user that has no approved spec and no milestone:

```sh
tasker ticket-planner start --repo codeguru42/tasker
```

tasker makes sure that the entries `ticket-planner` and `question` exist. Then it opens the new tab and starts the
session in it. It does not open the role database, sends no request to the issue tracker and makes no folder.

The session name and the label of the tab are `ticket-planner-set-<id>`. The `<id>` is six random characters from `a-z`
and `0-9`. The provider, the model, the effort and the output follow the same rules as with an initial name. This start
stores no start values. The start prompt gives them to the session as the value of `--start-values`. After the first
prompt of the user, the session runs [`tasker ticket-planner name`](#tasker-ticket-planner-name) itself. This command
gives the session its final name and its run folder.

The errors of `--report-to`, `HERDR_PANE_ID` and `--repo` are the same as in [Errors](#errors). This also holds for the
errors of [the override options](#the-override-options) and for the error
`repos.<key>.sessions.<role> is missing: add this entry to the configuration file`. A start error prints the same parts
as in [Start errors](#start-errors). tasker stored no row, so it removes nothing.

## `tasker ticket-planner handoff`

This command starts a new session of an open ticket planner in a new herdr tab. It works for each kind of ticket
planner. The old session writes its handoff file and then runs the command:

```text
tasker ticket-planner handoff <initial name> <file> [--repo <key>] [--report-to <workspace:pane>] [<override options>]
```

For example:

```sh
tasker ticket-planner handoff "M40 — Search" <run folder>/handoffs/2.md --repo codeguru42/tasker --report-to "$HERDR_PANE_ID"
```

The command needs both arguments:

- `<initial name>`: the initial name of the ticket planner. A ticket set planner has the name that you gave to
  `tasker ticket-planner name`.
- `<file>`: the handoff file. Its name is `<number>.md`, with a number from 1 and no leading zero, for example `2.md`.
  tasker reads the file only to make sure that it exists and is readable.

The options `--repo` and `--report-to` have the same rules as for
[`tasker ticket-planner start`](#tasker-ticket-planner). [The override options](#the-override-options) change the values
of the new session. Run the command in a herdr pane, in the folder where the new session must work.

### The start values of the handoff

tasker takes the start values of the newest session of the ticket planner from the role database. The stored values take
the place of the role entry. The override options go on top of them.

If one of the columns `provider`, `model`, `effort`, `config` and `subagents` of the newest session is NULL, tasker uses
the role entry for all values. It does not look at an older session.

The entries `ticket-planner` and `question` of [`sessions`](../../../docs/config.md#sessions) must exist also with
stored values. The configuration still gives the limits and the values of the question sessions.

The field `subagent_overrides` holds all entries of the start values. It holds them also when you give no `--subagents`,
so it is never `null`.

### The steps of the handoff

The command does these steps in this order. If a step fails, the command stops.

1. It makes sure that the file has the correct name and is readable, and that the JSON of the options is correct.
2. It reads the configuration and makes sure that both entries exist. Then it opens the role database.
   [The change from `planner.db`](spec-planner.md#the-change-from-plannerdb) and
   [the layout migration](spec-planner.md#the-layout-migration) run at this step.
3. It looks for an open ticket planner and an open spec planner with the slug of the name. It continues only with an
   open ticket planner and no open spec planner.
4. It finds the start values and makes sure that they fit together.
5. It opens the new tab.
6. It adds the new session to the ticket planner in the role database, with the tab, the pane, the report pane and the
   start values.
7. It starts the session in the new pane.

The command needs no approved spec and makes no milestone and no folder. Only the layout migration can send a request to
GitHub. The old session, its tab and its row in the role database stay.
[`tasker ticket-planner close-tab`](#tasker-ticket-planner-close-tab) closes the old tab.

The session name and the label of the tab are the same as for the first session. The herdr agent name ends with the
number of the file, for example `ticket-planner-m36-ticket-plan-2`.

### The output of the handoff

After a good start, tasker prints the same two lines as in [Output](#output) and exits with code 0.

### Errors of the handoff

On failure, tasker prints the error on stderr and exits with code 1. These errors stop the command before it opens a
tab. For a ticket set planner, `<slug>` is the name slug.

- `error: missing required argument 'file'`: you gave no handoff file.
- `the name of the handoff file must be <number>.md, with a number from 1 and no leading zero: "<value>"`: rename the
  file.
- `the handoff file <path> does not exist`: `<path>` is the absolute path.
- `cannot read the handoff file <path>: <error>`: for example, the path names a folder.
- `the milestone <slug> has no open ticket planner`: the role database has no ticket planner for the slug, or the ticket
  planner ended.
- `the milestone <slug> has the open spec planner <number>, so its ticket planner cannot hand off`: a second line gives
  the name of the spec planner as `initial name: <initial name>`. Wait until this spec planner ends.

If the file and the JSON of an option both have a problem, tasker prints both problems in one run.

The errors of `--report-to`, `HERDR_PANE_ID`, `--repo`, the initial name, the role database and a missing entry are the
same as in [Errors](#errors). [The override options](#the-override-options) gives the errors of the values. Stored
values can also cause them, for example after a change of the configuration format. An override can then repair the
values.

If the tab does not open, the role database does not change. If tasker cannot store the new session, it prints the error
and the IDs of the open tab. No session runs in this tab.

A start error prints the same parts as in [Start errors](#start-errors). The error code decides what stays:

- If the code is `agent_name_taken`, no new session runs. tasker removes only the new session from the role database.
  The cause is a running session whose name has the same first characters and whose handoff file has the same number.
- After each other start error, a session can run, so the new session stays in the role database.

If the removal fails, tasker also prints `cannot remove the new session from the role database: <error>`. The new
session then stays in the role database.

## `tasker ticket-planner name`

This command gives a ticket set planner its name and its run folder. The session runs it in its own pane:

```text
tasker ticket-planner name <name> --start-values <json> [--repo <key>]
```

The option `--start-values` is required. Its value is a JSON object with exactly the keys `session_id`, `provider`,
`model`, `effort`, `config` and `subagents`. The start prompt of the session gives this value as a quoted shell
argument, and the session copies it unchanged. Each run of the command before the name is stored uses the same
`--start-values` argument, also after a refused name. After the name is stored, the session does not run the command
again.

The name is the name of the request, for example `Fix Login`. The name slug follows the same rule as the milestone slug,
so `Fix Login` gives `fix-login`. [Choose the repo](spec-planner.md#choose-the-repo) gives the rules for `--repo`.

### The steps of the name

The command does these steps in this order. If one of the steps 1 to 8 fails, the command stops.

1. It makes sure that the name gives a name slug, that `HERDR_TAB_ID` and `HERDR_PANE_ID` have a value, and that
   `--start-values` has the correct form.
2. It reads the configuration and finds the repo. It also makes sure that the entry `ticket-planner` exists and that the
   values of `--start-values` fit together.
3. It opens the role database. [The change from `planner.db`](spec-planner.md#the-change-from-plannerdb) and
   [the layout migration](spec-planner.md#the-layout-migration) run at this step.
4. It makes sure that the role database has no session with the `session_id` of `--start-values`.
5. It makes sure that no open or closed milestone has the name slug.
6. It makes the folder of the name slug. An entry at this path is an error.
7. It makes the run folder `ticket-planner/1/` in this folder, with its folders and its question state file. See
   [the data-root folders](../../../docs/dev/code/data-root.md#folders) for the paths.
8. It stores the ticket planner in the role database, with the tab and the pane of the session and no report pane. It
   also stores the values of `--start-values`.
9. It renames the tab, the herdr agent and the session.

The session name and the label of the tab are then `ticket-planner-<name slug>`. The herdr agent name has at most 32
characters, so it is the first 32 characters of the session name. The `provider` in `--start-values` decides the rename.
With the provider `claude`, tasker sends `/rename <session name>` to the pane. With the provider `pi`, tasker does not
rename the session.

### The output of the name

After a good end, tasker prints the session name and the absolute path of the run folder on stdout. It exits with code
0:

```text
name: ticket-planner-fix-login
folder: <run folder>
```

### Errors of the name

On failure, tasker prints the error on stderr and exits with code 1. After each error of this section, the role database
has no new row.

A command with no `--start-values` stops before step 1 with
`error: required option '--start-values <json>' not specified`.

tasker prints all problems of step 1 together:

- `cannot make a path slug from "<name>"`: the name has no ASCII letter and no digit.
- `HERDR_TAB_ID is missing or blank`: you ran the command outside a herdr pane.
- `HERDR_PANE_ID is missing or blank`: you ran the command outside a herdr pane.
- `--start-values is not valid JSON: <error>`: the value is not the copy of the start prompt.
- `--start-values must be a JSON object`: the value is JSON of another type.
- `--start-values is not valid:`: a key is missing or unknown, or a value has the wrong form. One line for each problem
  follows, in the form `  - <problem>`.

These errors come from the later steps:

- `repos.<key>.sessions.ticket-planner is missing: add this entry to the configuration file`: the command makes no
  folder and no row, and it renames nothing.
- `the values of --start-values are not valid:`: the values do not fit together. One line for each problem follows, in
  the form `  - <problem>`. The command makes no folder and no row, and it renames nothing.
- `this session already has a name: "<initial name>"`: an earlier run of this session stored this name. Do not run the
  command again. The command makes no folder and no row, and it renames nothing.
- `a milestone already has the slug <slug>: "<title>" (<state>)`: use another name. If more than one milestone matches,
  the list names each of them.
- `the folder <path> exists`: a milestone, another request or an orchestrator already uses the name slug. tasker does
  not change the folder.
- `cannot make the folder <path>: <error>`: for example, the name is too long for a folder.
- `cannot remove the folder <path>: <error>`: step 7 or step 8 failed, and tasker cannot remove the folder that it made.
  This line comes after the error of the step. Remove the folder before you use the name again.
- `the jira tracker has no milestones`: the repo has a Jira tracker. The command does not work for such a repo.

If step 7 or step 8 fails, tasker removes the folder that it made. You can then run the command again with the same
name.

The errors of `--repo` and the role database are the same as in [Errors](#errors). An error of the read of the
milestones also stops the command.

### A failed rename

If a rename fails, tasker still does the other renames. It then prints one line for each failed rename, the two lines of
the output and one more sentence on stderr. It prints nothing on stdout and exits with code 1. For example:

```text
rename agent: herdr agent rename w1:p2 ticket-planner-fix-login failed (agent_launch_pending): agent name cannot change while startup is pending
name: ticket-planner-fix-login
folder: <run folder>
The name is stored. Do not run the command again.
```

The folder and the stored ticket planner stay. For `/rename`, tasker knows only that herdr accepted the text. It does
not know that the session took the name.

### A resume of the session

If the session ended, the user resumes it with the agent itself, for example with `claude --resume`. A resume changes no
row. The stored tab ID and pane ID stay those of the newest stored session. Before a handoff, this is the tab where
`tasker ticket-planner name` ran. After a handoff, it is the tab that the handoff opened.
[Limits of the end](#limits-of-the-end) says what this means for a session in another tab.

## `tasker ticket-planner close-tab`

This command closes the tab of the old session after a handoff. Run it in the pane of the old session:

```text
tasker ticket-planner close-tab <initial name> [--repo <key>]
```

tasker finds the ticket planner by the repo and the milestone slug. It takes the open ticket planner, or else the newest
ended one. Then it finds the old session by `HERDR_PANE_ID`. It reads the present tab of this pane from herdr, because
you can move a pane to another tab. If this tab has exactly one pane, tasker closes the tab.

After a good close, tasker prints nothing and exits with code 0. herdr can end the command together with the tab. The
command changes no session in the role database and records no end.

After an error, tasker prints the error on stderr and exits with code 1. The tab stays open.

- `HERDR_PANE_ID must be a workspace:pane ID: <value>`: you ran the command outside a herdr pane.
- `the milestone <slug> has no ticket planner`: the role database has no ticket planner for the milestone, or the role
  database is missing. The command does not make it.
- `the ticket planner of the milestone <slug> has no session in pane <pane>`: a session that started without the command
  has no row. For such a session, the user closes the tab.
- `the session in pane <pane> is the newest session of the ticket planner, so its tab stays open`: run the command in
  the pane of the old session.
- An error of herdr: herdr cannot read the pane or the tab, gives no tab for the pane, or cannot close the tab. A tab
  that does not have exactly one pane also gives this error.

The errors of `--repo`, the initial name and the role database are the same as in [Errors](#errors).

## `tasker ticket-planner end`

This command is the last command of a ticket planner. It makes sure that no work is open, marks the ticket planner as
ended and closes its tab. You can run it in any terminal, also outside herdr:

```text
tasker ticket-planner end <initial name> [--repo <key>] [--force]
```

tasker finds the ticket planner by the repo and the milestone slug. It takes the open ticket planner, or else the newest
ended one. The command closes the tab that the role database holds for the newest session of this ticket planner. It
does not use the tab where you run the command.

### The checks of the end

Without `--force`, tasker does all these checks and prints all problems in one list:

- No proposal file waits. If a file has no row in `proposal-states.md`, or one of its rows has a state that is not done,
  the file waits. For a file in `proposals/`, the done states are `ended` and `in spec`. For a file behind an outside
  link, the done states are `duplicate`, `in spec`, `posted` and `dropped`.
- No question has the state `open` in the question state file.
- The milestone has an open orchestrator in the role database.
- The tab has no pane other than the pane of the ticket planner. If the tab is gone, this check passes.
- The milestone has no open spec planner.

A file or a tab that tasker cannot read is also a problem. For a file, the line is `cannot read <path>: <error>`. Only
`proposal-states.md` and the folder `outside-spec/` can be missing. If tasker finds a problem, it changes no row, closes
no tab and exits with code 1. For example, it prints this text on stderr:

```text
cannot end ticket planner 1 for codeguru42/tasker "M36 — Ticket Planner":
- these proposal files wait: proposals/4.md, ../outside-spec/2/7.md
- these questions are open: tp-1.4
- no orchestrator started for the milestone m36-ticket-planner
- the tab w1:t2 has 1 other pane
- spec planner 2 is open, initial name: "M36: \"Ticket\" Planner 2"
```

If no session continues the work of the open spec planner, end it first.
[End a spec planner](spec-planner.md#end-a-spec-planner) gives the command.

### The close of the tab

After the checks, tasker stores the end in the role database and then closes the tab with all its panes. If you run the
command in this tab, herdr can end the command together with the tab. The end then stays in the role database, but you
see no output. If the command still runs after a good close, it prints this line and exits with code 0:

```text
Ended ticket planner 1 for codeguru42/tasker "M36 — Ticket Planner".
```

If herdr reports a failed close, tasker reads the tab one time. If the tab is gone, the end is good. Otherwise tasker
removes the end from the role database, prints `cannot close the tab <tab id>: <error>` and exits with code 1. You can
then run the command again.

After a good end, you can run the command again. tasker then does all steps again, also the checks. The first end stays
in the role database, also after a failed close.

### The end with no check

With `--force`, tasker does no check. Use this option for a ticket planner whose session does not continue the work.
Examples are the time after a start error and the time after the user stops the work. A new run can continue its work.
This also holds for a ticket planner that posted tickets. The role database keeps the end as a forced end.

A forced end of a ticket set planner clears its name. A milestone planner can then start with this name, and it gets the
next run number. A normal end does not clear the name. `tasker ticket-planner name` still refuses the name, because its
folder exists.

CAUTION: Before you use `--force`, look at the panes of the tab. The command closes each pane of the tab, and you lose a
talk that is open in a pane.

### Errors of the end

On these errors, tasker prints the error on stderr and exits with code 1. They also apply with `--force`.

- `the milestone <slug> has no ticket planner`: the role database has no ticket planner for the milestone, or the role
  database is missing. The command does not make it.
- `the role database has no tab for the ticket planner of the milestone <slug>`: the role database is damaged.
- `cannot close the tab <tab id>: <error>`: the tab is open, or tasker cannot read it after the failed close.
- `cannot remove the end mark from the role database: <error>`: this line comes after the line of a failed close. The
  ticket planner stays ended. When you can close the tab, run the command again.

The errors of `--repo`, the initial name and the role database are the same as in [Errors](#errors).

### Limits of the end

The command closes only the tab in the role database. If the user resumed the session in another tab, that tab stays
open.

## `tasker ticket-planner show`

This command prints the data of a ticket planner and of all its sessions. It only reads. You can run it in any terminal,
also outside herdr:

```text
tasker ticket-planner show <initial name> [--repo <key>]
```

tasker finds the ticket planner by the repo and the milestone slug. It takes the open ticket planner, or else the newest
ended one. The command prints the data on stdout and exits with code 0. For example, it prints this text:

```text
repo: codeguru42/tasker
milestone slug: m36-ticket-planner
initial name: M36 — Ticket Planner
run number: 1
state: open
session 1:
  tab: w1:t2
  pane: w1:p3
  report pane: none
  started: 2026-12-25T15:30:00.000Z
session 2 (current):
  tab: w1:t5
  pane: w1:p6
  report pane: w1:p3
  started: 2026-12-26T09:00:00.000Z
```

The oldest session comes first. The text `(current)` marks the newest session, which is the current one. For an ended
ticket planner, the state is `ended`. The next line then gives the kind of the end, for example `kind of end: forced`.

The value `none` means that the role database has no value for this item. If the ticket planner has no session, the line
`sessions: none` replaces the sessions. Both are normal output.

On these errors, tasker prints the error on stderr, prints nothing on stdout and exits with code 1:

- `the milestone <slug> has no ticket planner`: the role database has no ticket planner for the milestone, or the role
  database is missing. The command does not make it.
- `error: missing required argument 'initial name'`: you ran the command with no initial name.

The errors of `--repo`, the initial name and the role database are the same as in [Errors](#errors).

## `tasker ticket-planner show-proposals`

This command prints the proposal files of a ticket planner. It only reads. You can run it in any terminal, also outside
herdr:

```text
tasker ticket-planner show-proposals <initial name> [--repo <key>]
```

tasker finds the ticket planner by the repo and the milestone slug. It takes the open ticket planner, or else the newest
ended one. The command prints the files in `proposals/` of the run folder of this ticket planner. Then it prints the
outside proposals, which are the files behind each link in `ticket-planner/outside-spec/`. It skips each folder in these
places.

The files of a folder come in the order of their numbers, for example `2.md` before `10.md`. Each file with another
name, for example `notes.txt`, comes after them in plain text order. The outside proposals come in the order of the
numbers of their links.

The command prints the path, the state and the text of each file on stdout and exits with code 0. For example, it prints
this text:

```text
proposal file 1 of 2: <data root>/codeguru42-tasker/m36-ticket-planner/ticket-planner/1/proposals/1.md
state: no recorded state

<the text of the file>

proposal file 2 of 2: <data root>/codeguru42-tasker/m36-ticket-planner/ticket-planner/outside-spec/1/4.md
state: posted

<the text of the file>
```

The path of an outside proposal goes through the link, so it shows the number of the spec planner. The text of a file
does not change. If the text has no final line end, tasker adds one.

The state is the text that `proposal-states.md` of the run folder gives for the file. The command does not work out a
state itself.

- If the file has no row, the line is `state: no recorded state`. A file with no recorded state is normal output.
- If the file has more than one row, the line gives the state of each row, for example `state: waiting, ended`.
- If the state in a row is empty, the line gives `(empty)` for it.

A missing `proposals/`, a missing `outside-spec/` and a missing `proposal-states.md` are no errors. If no proposal file
exists, the command prints this line and exits with code 0:

```text
ticket planner 1 for codeguru42/tasker "M36 — Ticket Planner" has no proposal file
```

On these errors, tasker prints the error on stderr, prints nothing on stdout and exits with code 1:

- `the milestone <slug> has no ticket planner`: the role database has no ticket planner for the milestone, or the role
  database is missing. The command does not make it.
- `error: missing required argument 'initial name'`: you ran the command with no initial name.
- `cannot read <path>: <error>`: tasker cannot read this file or folder. It prints one line for each failed read. A link
  in `outside-spec/` to a missing folder also gives this error. If tasker cannot read `proposal-states.md`, it prints
  only the line of this file.

The errors of `--repo`, the initial name and the role database are the same as in [Errors](#errors).
