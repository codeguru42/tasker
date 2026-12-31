---
name: setup
description: Load this document when you run or change a tasker setup command.
---

# Setup commands

These commands check or change the setup of tasker. They need no task. [Shared errors](../SKILL.md#shared-errors) lists
the errors that many commands share.

## `tasker show-config`

Prints the configuration as JSON, with the defaults filled in. It prints `"***"` in place of `apiToken` and `email` of
each `issueTracker`.

With `--all`, it also prints each optional key that has no default and that the file does not set. The value of each
such key is `null`.

If the repo key of `--repo` does not exist, the command prints an error and exits with code 1.

## `tasker show-config-schema`

Prints a JSON array of configuration schema entries. Each entry has its path, type, required flag and description. It
also prints accepted values, defaults, provider names and input constraints when they apply.

The paths use `<key>` for a repo key and `<name>` for a tracker name. For example, use `repos.<key>.forge` or
`trackers.<name>.provider`. A real map key is not accepted.

Give a path to print its entry and all entries below it. For example, `tasker show-config-schema repos.<key>.forge`
prints the forge entry and its fields.

If the path does not exist, the command prints `configuration key path not found: <path>` on stderr and exits with
code 1.

## `tasker doctor`

Makes sure that the configuration, the data root, git, `gh`, `acli`, `claude`, `codex`, `pi` and the accounts work
before you start a task. The command has no options.

The command first prints the version line, `ok    tasker version: <version>`. `<version>` is the text that
`tasker --version` prints. The command prints this line before it loads the configuration. As a result, the line also
shows when no check runs. The line never changes the exit code.

The command runs these checks one at a time, in this order:

- `data root`: makes the missing folders of `dataRoot`, then writes one temporary file there and deletes it.
- `free space`: warns when the free space of the file system of `dataRoot` is below `dataRootMinFreeBytes`.
- Once for each version control provider that the configuration uses, in the order of first use: the checks of the
  provider. For `git`, `git version` runs once, and the identity, connection and lock-file checks then run for each
  repo, in the order of the configuration.
- For each repo, `tracker config: <repo key>` checks enabled tracker writes for missing targets. These read-only checks
  run after the version control checks and before the issue tracker checks. The command prints one `warn` for each
  missing target. A GitHub `board.inProgress` target prevents the missing start-target warning. When the warning occurs,
  the detail still says that start skips the in-progress write and names the full configuration key, for example
  `repos.tasker.issueTracker.inProgressLabel` for GitHub or `repos.tasker.issueTracker.inProgressStatus` for Jira.
- A missing GitHub `doneLabel` also gets a warning when `updateOnFinish` is `true`. The detail says that finish closes
  the issue as completed. This is the GitHub fallback when no done label is set. A missing Jira `doneStatus` warning
  says that finish cannot move the issue to a done status and its tracker write will warn. The warning names the full
  configuration key, for example `repos.tasker.issueTracker.doneStatus`.
- Once for each issue tracker that the configuration uses, in the order of first use: the checks of the tracker. For
  `github`, `gh version` runs once, `gh auth` runs once for each account, and the project and label checks run for each
  repo. The board check runs after the project and label checks for each repo that sets `board`. For `jira`, `acli auth`
  runs once, and `jira token: <repo key>` runs for each repo that sets `baseBranchFieldName`.
- Once for each assistant provider that a role names, in the order of first use: the checks of the provider. For
  `claude`, these are `claude version` and `claude login`, and on Linux also `sandbox: bwrap` and `sandbox: socat`. For
  `codex`, these are `codex version` and `codex login`. For `pi`, these are `pi version`, on Linux also
  `sandbox: bwrap`, `pi-auth:<upstream>` for each upstream of the roles with the provider `pi`, `superpowers:pi` and
  `simple-english:pi`.

After the version line, the command prints one line for each check. Each line, also the version line, has a status
(`ok`, `warn` or `error`), a name and the first line of the detail. The other lines of the detail and the remediation
follow with an indent. The command prints the lines of a check before the next check starts.

The command exits with these codes:

- 1 when the configuration does not load. No check runs.
- 1 when a required check gives `error`. The later checks still run.
- 0 in all other cases. A `warn` never changes the exit code.

The checks never change the remote, GitHub or the clone. The writes are one temporary file in `dataRoot`, which the
check deletes, the credentials file of pi and files of Claude Code. `pi-auth:<upstream>` can write the credentials file
of pi, because pi refreshes an expired OAuth login in that check. `claude login` runs `claude auth status --json`. In an
empty `CLAUDE_CONFIG_DIR` folder, `claude auth status` creates `.claude.json`, `.claude.json.lock` and `backups`. No one
measured a folder that holds a login.

## `tasker install-skills`

Copies each skill of the installed tasker into each folder of `skillsDirs`. The command has no options.

A skill is a folder under the `skills` folder of the installed tasker. Before the steps for a folder, the command
compares the real path of the folder with the real path of the `skills` folder of the installed tasker. A real path is
the path with each symbolic link resolved. If the two real paths are the same, the command does no step for that folder.
It prints `error: cannot install to <folder>: it is the skills folder of tasker` on stderr. Then the command goes on
with the next folder.

For each other folder of `skillsDirs`, in order, and for each skill, in name order, the command does these steps:

1. Make the folder, with its missing parents, when it does not exist.
2. Remove `<folder>/<name>` when it exists.
3. Copy the skill to `<folder>/<name>`.

After the copy, the command prints `installed <name> to <folder>/<name>`. When a step fails, the command prints
`error: cannot install <name> to <folder>/<name>: <reason>` on stderr. Then the command goes on with the next folder.

The command exits with these codes:

- 1 when the configuration does not load. Nothing is copied.
- 1 when a step for a folder fails, or when the command refuses a folder. The next folder still gets the skills.
- 0 in all other cases.

## `tasker model`

Prints or sets the roles of a repo. For an assistant role, the command prints or sets the provider, the model, the
effort and the `config`. For a session role or a subagent role, it prints or sets the model and the effort. The form is:

```bash
tasker model <repo> [--role <role>] [--provider <provider>] [--model <model>] [--effort <effort>] [--config <json>]
```

The command needs no task and changes no task. For the configuration file, see
[the Configuration section](../SKILL.md#configuration).

`<repo>` is a key of `repos` in the configuration, for example `codeguru42/tasker`. An issue key is not a repo key.

A run with `--provider`, `--model`, `--effort` or `--config` is a set. A set changes one role and needs `--role`. Each
other run is a print.

The assistant roles are `plan`, `execute` and `review`. The session roles are `ticket-planner`, `orchestrator`,
`question` and `spec-planner`. The subagent roles are `issue-planner`, `ticket-list`, `ticket-list-review`,
`issue-draft`, `issue-review`, `issue-post`, `write`, `opener`, `reuse` and `task`.

The providers are `claude`, `pi` and `codex`. The options `--provider` and `--config` are only for the assistant roles.
The efforts are `low`, `medium`, `high`, `xhigh` and `max`. The efforts `xhigh` and `max` are for a session role or a
subagent role only.

### The output

The command prints one JSON object on stdout. The entry `assistant.<role>` has the keys `provider`, `model`, `effort`
and `config`. The entry `sessions.models.<role>` has the keys `model` and `effort`. If a session role or a subagent role
has no entry in the file, its value is `null`. The values are those of the loaded configuration, so `config` also shows
the defaults that the file does not have.

A print with no `--role` gives each role. The order is plan, execute, review, ticket-planner, orchestrator, question,
spec-planner, issue-planner, ticket-list, ticket-list-review, issue-draft, issue-review, issue-post, write, opener,
reuse, task. With `--role`, the object has only the entry of that role. For example,
`tasker model codeguru42/tasker --role execute` prints this object:

```json
{
  "assistant": {
    "execute": {
      "provider": "pi",
      "model": "openrouter/auto",
      "effort": "medium",
      "config": {
        "trustedExtensions": [],
        "correctiveTurns": 1
      }
    }
  }
}
```

### A set

For an assistant role, a set changes `repos.<key>.assistant.<role>`. For a session role or a subagent role, it changes
`repos.<key>.sessions.models.<role>`. It adds the keys `sessions`, `models` and the role when the file has no such key.
A session role or a subagent role with no entry needs both `--model` and `--effort`. A key with no option keeps its
value.

The value of `--config` is a JSON object with keys for the `config` of the role:

- If the provider stays the same, tasker merges the keys into the old `config`. A new value replaces the old value as a
  whole, also a list.
- If the provider changes, the object is the whole new `config`.
- If the value of a key is `null`, tasker removes the key. If no key stays, tasker removes `config` from the file.

If the provider changes with no `--config`, the old `config` stays. If the old `config` does not fit the new provider,
the command fails. To remove the old `config`, give `--config '{}'` with the new provider.

Before it writes, the command makes sure that the new configuration is valid, with the model check of the provider. Then
it writes the new file in one step: a temporary file and a rename. It writes no default to the file. It prints the new
entry of the role on stdout. It prints this note on stderr:
`note: the new provider, model and effort apply only to new sessions. A continued session keeps the provider, the model and the effort that it started with. A continued pi session runs on the model that pi reported, if pi reported one. A continued pi session still trusts the extensions that it started with, even if you remove them from the config of the role.`
A print gives no note.

### The errors

In each of these cases, the command prints an error on stderr, exits with code 1 and does not change the file. The
command finds the first four cases before it reads the configuration. If a run has more than one of the first three
problems, the command prints each one on its own line. For a session role or a subagent role, the command does not read
the value of `--config`. As a result, it reports no problem of that value.

- A set has no `--role`. The error is `name the role with --role`.
- You give `--provider` or `--config` for a session role or a subagent role. The error is
  `--provider is only for an assistant role, not for the role <role>`, or the same text with `--config`.
- The value of `--config` is not a JSON object. The error is `--config must be a JSON object`. If the value is not valid
  JSON, the error is `--config is not valid JSON: <reason>`.
- You give an unknown role, provider or effort, or a second argument after `<repo>`. For example, the model as a second
  argument gives `error: too many arguments for 'model'. Expected 1 argument but got 2`.
- The configuration does not load. The command prints the loader errors. It does not check the repo key.
- `<repo>` is not a key of `repos`. The error is `repo key not found: <key>`. The check is exact-case. For example,
  `CodeGuru42/Tasker` gives this error.
- A session role or a subagent role has no entry, and you do not give both options. The error is
  `the role <role> has no entry: give --model and --effort`.
- The new configuration is not valid. For example, the model fails the model check of the provider, the `config` has a
  key that the provider does not have, or an assistant role gets `xhigh` or `max`. The error lists the problems.
