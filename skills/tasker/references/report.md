---
name: report
description: Load this reference when a session prints its report with tasker.
---

## `tasker orchestrator report`

Prints the report of an orchestrator on stdout. The command changes nothing. It needs no task, no configuration and no
input file.

```text
tasker orchestrator report --topic <text> --id <report id> [--action <text>] [--fact <text>] [--question <id>] --handoff <recommendation> --reason <text>
```

The values of `--topic` and `--id` make the first line of the report. The command needs both values.
[The options](#the-options) gives the other values.

For example, this command prints the report below it:

```sh
tasker orchestrator report --topic 'Landing of a ticket' --id 'orchestrator-m31-57' --action '[#12](https://github.com/codeguru42/tasker/issues/12) (the help text) landed.' --question 'or-1.58' --handoff 'not yet' --reason 'The landing count is 3, and the count of a suggestion is 12.'
```

```text
Report: Landing of a ticket (orchestrator-m31-57)

[#12](https://github.com/codeguru42/tasker/issues/12) (the help text) landed.

Open questions:
1. or-1.58

Handoff recommendation: not yet. The landing count is 3, and the count of a suggestion is 12.
```

## `tasker spec-planner report`

Prints the report of a spec planner on stdout. The command changes nothing. It needs no task, no configuration and no
input file.

```text
tasker spec-planner report [--action <text>] [--fact <text>] [--question <id>] --handoff <recommendation> --reason <text>
```

The command has no `--topic` and no `--id`, so the report starts with its actions. [The options](#the-options) gives the
values.

## `tasker ticket-planner report`

Prints the report of a ticket planner on stdout. The command changes nothing. It needs no task, no configuration and no
input file.

```text
tasker ticket-planner report [--action <text>] [--fact <text>] [--question <id>] --handoff <recommendation> --reason <text>
```

The command has no `--topic` and no `--id`, so the report starts with its actions. [The options](#the-options) gives the
values.

## The options

Each report command has these options:

| Option                       | Value                                                   |
| ---------------------------- | ------------------------------------------------------- |
| `--action <text>`            | One action with its result                              |
| `--fact <text>`              | One other fact                                          |
| `--question <id>`            | The question id of one open question                    |
| `--handoff <recommendation>` | The handoff recommendation: `hand off now` or `not yet` |
| `--reason <text>`            | The reason for the recommendation, in full sentences    |

The command needs `--handoff`, `--reason` and at least one of `--action`, `--fact` and `--question`.

The options `--action`, `--fact` and `--question` can repeat. For a second action, fact or question, give the option
again. Each other option takes one value. This also holds for `--topic` and `--id` of `tasker orchestrator report`.

The report gives the actions first. Then it gives the other facts, the numbered list of question ids and the handoff
recommendation. A part with no value does not show, and its heading does not show either. The command prints each value
word for word.

## The quotes of a value

- Put each value in single quotes.
- Write each inner single quote as `'\''`.
- A value can hold line ends.
- Start no second or later line of a value with `#`. Such a line can stop the match of the call with a permission rule
  for `tasker`.

## Report errors

If a value is missing or wrong, the command prints no report. It prints one line for each problem on stderr and exits
with code 1. An empty value counts as missing. A second value for an option that takes one value counts as wrong. These
are the lines:

- `--topic needs a value` and `--id needs a value`, only for `tasker orchestrator report`
- `--action has an empty value`, and the same line for `--fact` and `--question`
- `one of --action, --fact and --question needs a value`
- `--handoff needs a value: "hand off now" or "not yet"`
- `--handoff must be "hand off now" or "not yet": <value>`
- `--reason needs a value`
- `<option> given more than once; give it one time`, for `--topic`, `--id`, `--handoff` and `--reason`

If an option that takes one value occurs more than once, the command prints only the last line of this list for that
option. It does not also report the values of that option.
